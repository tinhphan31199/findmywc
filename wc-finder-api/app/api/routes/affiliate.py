from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session
from sqlalchemy.sql import Select

from app.core.database import get_db
from app.core.rate_limit import limiter, user_or_ip_key
from app.core.security import get_optional_user
from app.models.affiliate import (
    AffiliateCategory,
    AffiliateEvent,
    AffiliateProduct,
    AffiliateProvider,
)
from app.schemas.affiliate import AffiliateEventRequest
from app.services.affiliate_links import (
    AFFILIATE_DISCLOSURE,
    AFFILIATE_PRICE_NOTE,
    validate_affiliate_url,
)

router = APIRouter(prefix="/affiliate", tags=["affiliate"])


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _visible_query(now: datetime | None = None) -> Select:
    moment = now or _now()
    return (
        select(AffiliateProduct, AffiliateCategory, AffiliateProvider)
        .join(AffiliateCategory, AffiliateProduct.category_id == AffiliateCategory.id)
        .join(AffiliateProvider, AffiliateProduct.provider_id == AffiliateProvider.id)
        .where(
            AffiliateProduct.status == "ACTIVE",
            AffiliateCategory.status == "ACTIVE",
            AffiliateProvider.status == "ACTIVE",
            or_(
                AffiliateProduct.starts_at.is_(None),
                AffiliateProduct.starts_at <= moment,
            ),
            or_(
                AffiliateProduct.ends_at.is_(None),
                AffiliateProduct.ends_at >= moment,
            ),
        )
    )


def _product_card(
    product: AffiliateProduct,
    provider: AffiliateProvider,
) -> dict:
    # Mobile chỉ nhận dữ liệu hiển thị; tuyệt đối không lộ URL tiếp thị
    # hay hoa hồng — các trường này chỉ dành cho admin.
    return {
        "id": str(product.id),
        "name": product.name,
        "slug": product.slug,
        "shortDescription": product.short_description,
        "imageKey": product.image_key,
        "imageUrl": product.image_url,
        "priceOriginal": product.price_original,
        "priceSale": product.price_sale,
        "reason": product.reason,
        "ctaLabel": product.cta_label,
        "featured": bool(product.featured),
        "provider": {
            "id": str(provider.id),
            "name": provider.name,
            "slug": provider.slug,
        },
    }


def _category_payload(category: AffiliateCategory) -> dict:
    return {
        "id": str(category.id),
        "slug": category.slug,
        "name": category.name,
        "description": category.description,
        "imageKey": category.image_key,
        "displayOrder": category.display_order,
    }


def _like_pattern(term: str) -> str:
    escaped = (
        term.lower()
        .replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )
    return f"%{escaped}%"


def _load_visible_product(
    db: Session,
    product_id: UUID,
    now: datetime | None = None,
) -> tuple[AffiliateProduct, AffiliateCategory, AffiliateProvider] | None:
    row = db.execute(
        _visible_query(now).where(AffiliateProduct.id == product_id)
    ).first()
    if row is None:
        return None
    return row[0], row[1], row[2]


@router.get("/discover")
def discover(db: Session = Depends(get_db)):
    now = _now()
    rows = db.execute(
        _visible_query(now).order_by(
            AffiliateCategory.display_order.asc(),
            AffiliateCategory.created_at.asc(),
            AffiliateProduct.featured.desc(),
            AffiliateProduct.display_order.asc(),
            AffiliateProduct.created_at.desc(),
            AffiliateProduct.id.asc(),
        )
    ).all()

    collections: dict[UUID, dict] = {}
    featured: list[dict] = []
    for product, category, provider in rows:
        card = _product_card(product, provider)
        collection = collections.get(category.id)
        if collection is None:
            collection = {
                **_category_payload(category),
                "products": [],
            }
            collections[category.id] = collection
        collection["products"].append(card)
        if product.featured:
            featured.append(card)

    return {
        "disclosure": AFFILIATE_DISCLOSURE,
        "priceNote": AFFILIATE_PRICE_NOTE,
        "featured": featured,
        "collections": sorted(
            collections.values(), key=lambda item: (item["displayOrder"], item["name"])
        ),
    }


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    now = _now()
    rows = db.execute(
        _visible_query(now).order_by(
            AffiliateCategory.display_order.asc(),
            AffiliateCategory.name.asc(),
        )
    ).all()
    counts: dict[UUID, int] = {}
    categories: dict[UUID, AffiliateCategory] = {}
    for _product, category, _provider in rows:
        counts[category.id] = counts.get(category.id, 0) + 1
        categories[category.id] = category
    items = []
    for category in sorted(
        categories.values(),
        key=lambda item: (item.display_order, item.name),
    ):
        items.append(
            {
                **_category_payload(category),
                "productCount": counts.get(category.id, 0),
            }
        )
    return {"items": items}


@router.get("/products")
def list_products(
    category: str | None = Query(default=None, max_length=80),
    featured: bool | None = Query(default=None),
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0, le=10000),
    db: Session = Depends(get_db),
):
    now = _now()
    base = _visible_query(now)
    if category:
        base = base.where(AffiliateCategory.slug == category.strip().lower())
    if featured is not None:
        base = base.where(AffiliateProduct.featured.is_(featured))
    search = (q or "").strip()
    if search:
        pattern = _like_pattern(search)
        base = base.where(
            or_(
                func.lower(AffiliateProduct.name).like(pattern, escape="\\"),
                func.lower(AffiliateProduct.short_description).like(pattern, escape="\\"),
                func.lower(AffiliateProduct.reason).like(pattern, escape="\\"),
            )
        )

    count_stmt = select(func.count()).select_from(base.order_by(None).subquery())
    total = int(db.execute(count_stmt).scalar_one() or 0)
    rows = db.execute(
        base.order_by(
            AffiliateCategory.display_order.asc(),
            AffiliateProduct.featured.desc(),
            AffiliateProduct.display_order.asc(),
            AffiliateProduct.created_at.desc(),
            AffiliateProduct.id.asc(),
        )
        .limit(limit)
        .offset(offset)
    ).all()

    return {
        "items": [_product_card(product, provider) for product, _cat, provider in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/products/{product_id}")
def get_product(product_id: UUID, db: Session = Depends(get_db)):
    loaded = _load_visible_product(db, product_id)
    if loaded is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm.")
    product, category, provider = loaded
    return {
        **_product_card(product, provider),
        "description": product.description,
        "category": _category_payload(category),
        "disclosure": AFFILIATE_DISCLOSURE,
        "priceNote": AFFILIATE_PRICE_NOTE,
    }


def _record_event(
    db: Session,
    product_id: UUID,
    event_type: str,
    user_id: str | None,
    source: str | None,
) -> None:
    db.add(
        AffiliateEvent(
            product_id=product_id,
            event_type=event_type,
            user_id=(user_id or None),
            source=source,
            created_at=_now(),
        )
    )
    db.commit()


@router.post("/products/{product_id}/view")
@limiter.limit("120/minute", key_func=user_or_ip_key)
def track_product_view(
    request: Request,
    product_id: UUID,
    payload: AffiliateEventRequest | None = None,
    user_id: str | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    del request
    if _load_visible_product(db, product_id) is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm.")
    _record_event(
        db,
        product_id,
        "VIEW",
        user_id,
        payload.source if payload else None,
    )
    return {"ok": True}


def _resolve_clickable_url(db: Session, product_id: UUID) -> str:
    loaded = _load_visible_product(db, product_id)
    if loaded is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy sản phẩm.")
    product, _category, provider = loaded
    try:
        url = validate_affiliate_url(product.affiliate_url, provider.allowed_domains)
    except ValueError as exc:
        raise HTTPException(
            status_code=422, detail="Liên kết sản phẩm chưa hợp lệ."
        ) from exc
    return url


def _handle_click(
    db: Session,
    product_id: UUID,
    user_id: str | None,
    source: str | None,
) -> str:
    url = _resolve_clickable_url(db, product_id)
    _record_event(db, product_id, "CLICK", user_id, source)
    return url


@router.post("/products/{product_id}/click")
@limiter.limit("60/minute", key_func=user_or_ip_key)
def track_product_click(
    request: Request,
    product_id: UUID,
    payload: AffiliateEventRequest | None = None,
    user_id: str | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    del request
    url = _handle_click(
        db,
        product_id,
        user_id,
        payload.source if payload else None,
    )
    return {"url": url}


@router.get("/products/{product_id}/go")
@limiter.limit("60/minute", key_func=user_or_ip_key)
def redirect_product_click(
    request: Request,
    product_id: UUID,
    user_id: str | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    del request
    url = _handle_click(db, product_id, user_id, "redirect")
    return RedirectResponse(url, status_code=302, headers={"Cache-Control": "no-store"})
