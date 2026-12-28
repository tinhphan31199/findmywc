import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest

from app.core.database import get_db
from app.core.security import get_optional_user
from app.main import app
from app.models.affiliate import (
    AffiliateCategory,
    AffiliateEvent,
    AffiliateProduct,
    AffiliateProvider,
)
from app.services.affiliate_links import (
    normalize_allowed_domains,
    validate_affiliate_url,
)

AFFILIATE_TABLES = [
    AffiliateCategory.__table__,
    AffiliateProvider.__table__,
    AffiliateProduct.__table__,
    AffiliateEvent.__table__,
]


@pytest.fixture
def affiliate_db(sqlite_session_factory):
    from app.core.database import get_db

    SessionLocal = sqlite_session_factory(AFFILIATE_TABLES)

    def override_db():
        session = SessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    db = SessionLocal()
    now = datetime.now(timezone.utc)

    wc = AffiliateCategory(
        id=uuid.uuid4(),
        slug="wc-cuu-ho",
        name="Bộ cứu hộ khi đi WC công cộng",
        description="Đồ nhỏ gọn cho WC công cộng.",
        image_key="AFFILIATE_COLLECTION_WC",
        display_order=1,
        status="ACTIVE",
    )
    travel = AffiliateCategory(
        id=uuid.uuid4(),
        slug="du-lich-2-ngay",
        name="Bộ du lịch 2 ngày",
        description="Đồ dùng cho chuyến đi ngắn.",
        image_key="AFFILIATE_COLLECTION_TRAVEL",
        display_order=2,
        status="ACTIVE",
    )
    hidden_cat = AffiliateCategory(
        id=uuid.uuid4(),
        slug="bi-an",
        name="Bộ sưu tập đã ẩn",
        display_order=0,
        status="HIDDEN",
    )
    shopee = AffiliateProvider(
        id=uuid.uuid4(),
        slug="shopee",
        name="Shopee",
        website_url="https://shopee.vn/",
        allowed_domains="shopee.vn",
        status="ACTIVE",
    )
    tiki = AffiliateProvider(
        id=uuid.uuid4(),
        slug="tiki",
        name="Tiki",
        website_url="https://tiki.vn/",
        allowed_domains="tiki.vn",
        status="ACTIVE",
    )
    hidden_provider = AffiliateProvider(
        id=uuid.uuid4(),
        slug="an",
        name="Nhà cung cấp ẩn",
        website_url="https://an.example/",
        allowed_domains="an.example",
        status="HIDDEN",
    )
    db.add_all([wc, travel, hidden_cat, shopee, tiki, hidden_provider])
    db.flush()

    def make_product(
        category,
        provider,
        *,
        name,
        slug,
        featured=False,
        status="ACTIVE",
        starts_at=None,
        ends_at=None,
        url="https://shopee.vn/item",
        order=0,
    ):
        product = AffiliateProduct(
            id=uuid.uuid4(),
            category_id=category.id,
            provider_id=provider.id,
            name=name,
            slug=slug,
            short_description=f"Mô tả ngắn cho {name}.",
            description=f"Mô tả chi tiết cho {name}.",
            image_key=None,
            image_url=None,
            affiliate_url=url,
            price_original=30000,
            price_sale=19000,
            commission_rate=12.5,
            reason=f"Vì sao gợi ý {name}",
            cta_label="Xem ưu đãi",
            featured=featured,
            display_order=order,
            status=status,
            starts_at=starts_at,
            ends_at=ends_at,
            created_by="seed",
            created_at=now,
            updated_at=now,
        )
        db.add(product)
        return product

    visible = make_product(
        wc, shopee, name="Khăn ướt du lịch", slug="khan-uot", featured=True, order=1
    )
    visible_tiki = make_product(
        travel,
        tiki,
        name="Khăn microfiber",
        slug="khan-microfiber",
        url="https://tiki.vn/item",
        order=2,
    )
    hidden_product = make_product(
        wc, shopee, name="Sản phẩm ẩn", slug="san-pham-an", status="HIDDEN"
    )
    expired = make_product(
        wc,
        shopee,
        name="Sản phẩm hết hạn",
        slug="san-pham-het-han",
        ends_at=now - timedelta(days=1),
    )
    scheduled = make_product(
        wc,
        shopee,
        name="Sản phẩm chưa mở bán",
        slug="san-pham-chua-mo-ban",
        starts_at=now + timedelta(days=1),
    )
    hidden_cat_product = make_product(
        hidden_cat, shopee, name="Sản phẩm danh mục ẩn", slug="dm-an"
    )
    hidden_provider_product = make_product(
        wc, hidden_provider, name="Sản phẩm NCC ẩn", slug="ncc-an", url="https://an.example/x"
    )
    bad_url = make_product(
        wc,
        shopee,
        name="Sản phẩm link xấu",
        slug="san-pham-link-xau",
        url="https://evil.example/item",
    )
    db.commit()
    ids = {
        "visible": visible.id,
        "visible_tiki": visible_tiki.id,
        "hidden_product": hidden_product.id,
        "expired": expired.id,
        "scheduled": scheduled.id,
        "hidden_cat": hidden_cat.id,
        "hidden_provider": hidden_provider.id,
        "bad_url": bad_url.id,
        "SessionLocal": SessionLocal,
    }
    yield ids
    db.close()
    app.dependency_overrides.pop(get_db, None)


def test_validate_affiliate_url_enforces_https_and_allowlist():
    assert normalize_allowed_domains(" Shopee.vn, s.shopee.vn\nshopee.vn ") == [
        "shopee.vn",
        "s.shopee.vn",
    ]
    for bad in ("", "https://shopee.vn", "shopee.vn/path", "*.shopee.vn", "localhost"):
        with pytest.raises(ValueError):
            normalize_allowed_domains(bad)

    assert (
        validate_affiliate_url("https://shopee.vn/product?a=1", "shopee.vn")
        == "https://shopee.vn/product?a=1"
    )
    assert validate_affiliate_url(
        "https://s.shopee.vn/product", "shopee.vn"
    ).startswith("https://s.shopee.vn/")
    for bad in (
        "http://shopee.vn/product",
        "https://shopee.vn.evil.com/product",
        "https://evilshopee.vn/product",
        "https://shopee.vn@evil.com/product",
        "https://user:pass@shopee.vn/product",
        "https://shopee.vn:8443/product",
        "https://shopee.vn\\@evil.com",
        "javascript:alert(1)",
        "https://shopee.vn/ bad",
        "",
    ):
        with pytest.raises(ValueError):
            validate_affiliate_url(bad, "shopee.vn")


def test_discover_only_returns_visible_products_and_never_leaks_private_fields(
    client, affiliate_db
):
    response = client.get("/api/v1/affiliate/discover")
    assert response.status_code == 200, response.text
    body = response.json()
    assert "Một số sản phẩm là liên kết tiếp thị" in body["disclosure"]
    assert "Giá tham khảo" in body["priceNote"]
    assert [item["slug"] for item in body["collections"]] == ["wc-cuu-ho", "du-lich-2-ngay"]
    wc_collection, travel_collection = body["collections"]
    assert [item["name"] for item in wc_collection["products"]] == [
        "Khăn ướt du lịch",
        "Sản phẩm link xấu",
    ]
    assert [item["name"] for item in travel_collection["products"]] == ["Khăn microfiber"]
    assert [item["name"] for item in body["featured"]] == ["Khăn ướt du lịch"]
    assert wc_collection["imageKey"] == "AFFILIATE_COLLECTION_WC"
    assert wc_collection["products"][0]["imageKey"] is None

    serialized = json.dumps(body, ensure_ascii=False)
    for forbidden in (
        "affiliateUrl",
        "affiliate_url",
        "commissionRate",
        "commission_rate",
        "https://shopee.vn",
        "https://tiki.vn",
        "Sản phẩm ẩn",
        "Sản phẩm hết hạn",
        "Sản phẩm chưa mở bán",
        "Sản phẩm danh mục ẩn",
        "Sản phẩm NCC ẩn",
    ):
        assert forbidden not in serialized
    assert body["collections"][0]["products"][0]["id"] == str(affiliate_db["visible"])


def test_categories_and_products_filter_search_and_paging(client, affiliate_db):
    categories = client.get("/api/v1/affiliate/categories")
    assert categories.status_code == 200
    assert categories.json() == {
        "items": [
            {
                "id": categories.json()["items"][0]["id"],
                "slug": "wc-cuu-ho",
                "name": "Bộ cứu hộ khi đi WC công cộng",
                "description": "Đồ nhỏ gọn cho WC công cộng.",
                "imageKey": "AFFILIATE_COLLECTION_WC",
                "displayOrder": 1,
                "productCount": 2,
            },
            {
                "id": categories.json()["items"][1]["id"],
                "slug": "du-lich-2-ngay",
                "name": "Bộ du lịch 2 ngày",
                "description": "Đồ dùng cho chuyến đi ngắn.",
                "imageKey": "AFFILIATE_COLLECTION_TRAVEL",
                "displayOrder": 2,
                "productCount": 1,
            },
        ]
    }

    filtered = client.get("/api/v1/affiliate/products", params={"category": "du-lich-2-ngay"})
    assert filtered.status_code == 200
    payload = filtered.json()
    assert payload["total"] == 1
    assert payload["items"][0]["name"] == "Khăn microfiber"

    featured = client.get("/api/v1/affiliate/products", params={"featured": "true"})
    assert featured.json()["total"] == 1
    assert featured.json()["items"][0]["name"] == "Khăn ướt du lịch"

    searched = client.get("/api/v1/affiliate/products", params={"q": "MICRO"})
    assert searched.json()["total"] == 1
    assert searched.json()["items"][0]["slug"] == "khan-microfiber"

    wildcard = client.get("/api/v1/affiliate/products", params={"q": "%"})
    assert wildcard.json()["total"] == 0

    paged = client.get("/api/v1/affiliate/products", params={"limit": 1, "offset": 1})
    paged_body = paged.json()
    assert paged_body["total"] == 3
    assert paged_body["limit"] == 1
    assert paged_body["offset"] == 1
    assert len(paged_body["items"]) == 1

    missing_category = client.get(
        "/api/v1/affiliate/products", params={"category": "khong-co"}
    )
    assert missing_category.json()["items"] == []
    assert missing_category.json()["total"] == 0

    assert client.get("/api/v1/affiliate/products", params={"limit": 0}).status_code == 422
    assert client.get("/api/v1/affiliate/products", params={"limit": 51}).status_code == 422
    assert client.get("/api/v1/affiliate/products", params={"offset": -1}).status_code == 422


def test_product_detail_hides_private_fields_and_404_for_invisible(client, affiliate_db):
    visible = client.get(f"/api/v1/affiliate/products/{affiliate_db['visible']}")
    assert visible.status_code == 200
    body = visible.json()
    assert body["name"] == "Khăn ướt du lịch"
    assert body["description"] == "Mô tả chi tiết cho Khăn ướt du lịch."
    assert body["category"]["slug"] == "wc-cuu-ho"
    assert body["provider"] == {
        "id": body["provider"]["id"],
        "name": "Shopee",
        "slug": "shopee",
    }
    assert "Một số sản phẩm là liên kết tiếp thị" in body["disclosure"]
    serialized = json.dumps(body, ensure_ascii=False)
    assert "affiliateUrl" not in serialized
    assert "commissionRate" not in serialized
    assert "https://shopee.vn" not in serialized

    for key in (
        "hidden_product",
        "expired",
        "scheduled",
        "hidden_cat",
        "hidden_provider",
    ):
        response = client.get(f"/api/v1/affiliate/products/{affiliate_db[key]}")
        assert response.status_code == 404

    assert client.get("/api/v1/affiliate/products/not-a-uuid").status_code == 422


def test_view_and_click_record_events_for_optional_user(client, affiliate_db):
    app.dependency_overrides[get_optional_user] = lambda: "user-1"
    product_id = str(affiliate_db["visible"])

    view = client.post(
        f"/api/v1/affiliate/products/{product_id}/view",
        json={"source": " detail "},
    )
    assert view.status_code == 200
    assert view.json() == {"ok": True}

    click = client.post(
        f"/api/v1/affiliate/products/{product_id}/click",
        json={"source": "detail-cta"},
    )
    assert click.status_code == 200
    assert click.json() == {"url": "https://shopee.vn/item"}

    assert client.post(
        f"/api/v1/affiliate/products/{affiliate_db['hidden_product']}/view"
    ).status_code == 404
    assert client.post(
        f"/api/v1/affiliate/products/{product_id}/view", json={"source": "x", "extra": 1}
    ).status_code == 422

    db = affiliate_db["SessionLocal"]()
    events = db.query(AffiliateEvent).order_by(AffiliateEvent.id).all()
    assert [(e.event_type, e.user_id, e.source) for e in events] == [
        ("VIEW", "user-1", "detail"),
        ("CLICK", "user-1", "detail-cta"),
    ]
    db.close()


def test_anonymous_view_and_redirect_track_click(client, affiliate_db):
    product_id = str(affiliate_db["visible"])
    view = client.post(f"/api/v1/affiliate/products/{product_id}/view")
    assert view.status_code == 200

    go = client.get(
        f"/api/v1/affiliate/products/{product_id}/go", follow_redirects=False
    )
    assert go.status_code == 302
    assert go.headers["location"] == "https://shopee.vn/item"
    assert go.headers["cache-control"] == "no-store"

    missing = client.get(
        f"/api/v1/affiliate/products/{affiliate_db['hidden_product']}/go",
        follow_redirects=False,
    )
    assert missing.status_code == 404

    db = affiliate_db["SessionLocal"]()
    events = db.query(AffiliateEvent).order_by(AffiliateEvent.id).all()
    assert [(e.event_type, e.user_id, e.source) for e in events] == [
        ("VIEW", None, None),
        ("CLICK", None, "redirect"),
    ]
    db.close()


def test_click_rejects_disallowed_url_without_recording_event(client, affiliate_db):
    product_id = str(affiliate_db["bad_url"])
    click = client.post(f"/api/v1/affiliate/products/{product_id}/click")
    assert click.status_code == 422
    assert click.json()["detail"] == "Liên kết sản phẩm chưa hợp lệ."
    go = client.get(
        f"/api/v1/affiliate/products/{product_id}/go", follow_redirects=False
    )
    assert go.status_code == 422

    db = affiliate_db["SessionLocal"]()
    assert db.query(AffiliateEvent).count() == 0
    db.close()
