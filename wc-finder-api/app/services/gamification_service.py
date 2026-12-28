import math
import re
import unicodedata
import uuid
from sqlalchemy import case, func, select, text
from sqlalchemy.orm import Session
from app.models.gamification import ContributionEvent
from app.models.province import Province
from app.models.user import User

ACTION_TOILET_ADDED = "TOILET_ADDED"
ACTION_TOILET_VERIFIED = "TOILET_VERIFIED"
POINT_VALUES = {
    ACTION_TOILET_ADDED: 20,
    ACTION_TOILET_VERIFIED: 10,
}
ANONYMOUS_NAME = "Người đóng góp ẩn danh"

LEVELS = (
    {
        "code": "EXPLORER",
        "name": "Explorer",
        "min_points": 0,
        "icon": "sprout",
        "description": "Khám phá và thêm những WC đầu tiên cho bản đồ.",
    },
    {
        "code": "CONTRIBUTOR",
        "name": "Contributor",
        "min_points": 100,
        "icon": "compass",
        "description": "Chia sẻ đều đặn, giúp mọi người tìm thấy WC sạch.",
    },
    {
        "code": "GUARDIAN",
        "name": "Guardian",
        "min_points": 300,
        "icon": "shield",
        "description": "Người gìn giữ dữ liệu đáng tin cậy cho cộng đồng.",
    },
)

BADGES = (
    {
        "code": "first_contribution",
        "name": "Người khởi đầu",
        "description": "Có đóng góp đầu tiên cho bản đồ WC.",
        "icon": "sprout",
        "metric": "contributions",
        "target": 1,
    },
    {
        "code": "active_contributor",
        "name": "Người đóng góp tích cực",
        "description": "Đóng góp ít nhất 5 địa điểm hoặc lượt xác minh.",
        "icon": "star",
        "metric": "contributions",
        "target": 5,
    },
    {
        "code": "trusted_verifier",
        "name": "Chuyên gia xác minh",
        "description": "Xác minh ít nhất 3 địa điểm.",
        "icon": "shield",
        "metric": "verifications",
        "target": 3,
    },
    {
        "code": "guardian",
        "name": "Người bảo vệ cộng đồng",
        "description": "Đạt cấp Guardian với 300 điểm.",
        "icon": "trophy",
        "metric": "points",
        "target": 300,
    },
)

POINT_RULES = (
    {
        "action": ACTION_TOILET_ADDED,
        "label": "Thêm WC mới",
        "points": POINT_VALUES[ACTION_TOILET_ADDED],
    },
    {
        "action": ACTION_TOILET_VERIFIED,
        "label": "Xác minh địa điểm",
        "points": POINT_VALUES[ACTION_TOILET_VERIFIED],
    },
)

# Tên tỉnh/thành cũ hoặc tên thường gọi -> tên tỉnh/thành sau sáp nhập 2025.
_PROVINCE_ALIASES = {
    "sai gon": "ho chi minh",
    "tp hcm": "ho chi minh",
    "tphcm": "ho chi minh",
    "hcm": "ho chi minh",
    "ba ria": "ho chi minh",
    "vung tau": "ho chi minh",
    "ba ria vung tau": "ho chi minh",
    "con dao": "ho chi minh",
    "binh duong": "ho chi minh",
    "thu dau mot": "ho chi minh",
    "hai duong": "hai phong",
    "ha nam": "ninh binh",
    "nam dinh": "ninh binh",
    "quang nam": "da nang",
    "hoi an": "da nang",
    "binh dinh": "gia lai",
    "quy nhon": "gia lai",
    "pleiku": "gia lai",
    "kon tum": "quang ngai",
    "dak nong": "lam dong",
    "gia nghia": "lam dong",
    "binh thuan": "lam dong",
    "phan thiet": "lam dong",
    "da lat": "lam dong",
    "bao loc": "lam dong",
    "phu yen": "dak lak",
    "tuy hoa": "dak lak",
    "buon ma thuot": "dak lak",
    "ninh thuan": "khanh hoa",
    "phan rang": "khanh hoa",
    "thap cham": "khanh hoa",
    "long an": "tay ninh",
    "tan an": "tay ninh",
    "tien giang": "dong thap",
    "my tho": "dong thap",
    "ben tre": "vinh long",
    "tra vinh": "vinh long",
    "soc trang": "can tho",
    "hau giang": "can tho",
    "vi thanh": "can tho",
    "kien giang": "an giang",
    "rach gia": "an giang",
    "bac lieu": "ca mau",
    "hai phong": "hai phong",
    "thai binh": "hung yen",
    "ha giang": "tuyen quang",
    "yen bai": "lao cai",
    "bac kan": "thai nguyen",
    "vinh phuc": "phu tho",
    "hoa binh": "phu tho",
    "bac giang": "bac ninh",
    "quang binh": "quang tri",
    "dong hoi": "quang tri",
    "dong ha": "quang tri",
    "thua thien hue": "hue",
    "ha long": "quang ninh",
    "cam pha": "quang ninh",
    "mong cai": "quang ninh",
    "vinh": "nghe an",
    "bien hoa": "dong nai",
    "tp thu duc": "ho chi minh",
    "thu duc": "ho chi minh",
}

_PREFIXES = ("thanh pho ", "tinh ", "tp ")


def _fold(value: str | None) -> str:
    raw = (value or "").lower().replace("đ", "d")
    raw = unicodedata.normalize("NFD", raw)
    raw = "".join(ch for ch in raw if unicodedata.category(ch) != "Mn")
    raw = re.sub(r"[^a-z0-9]+", " ", raw)
    return re.sub(r"\s+", " ", raw).strip()


def _strip_admin_prefix(value: str | None) -> str:
    norm = _fold(value)
    for prefix in _PREFIXES:
        if norm.startswith(prefix):
            norm = norm[len(prefix):].strip()
            break
    return norm


def points_rules() -> list[dict]:
    return [dict(rule) for rule in POINT_RULES]


def _level_progress(points: int) -> dict:
    pts = max(0, int(points or 0))
    idx = 0
    for i, level in enumerate(LEVELS):
        if pts >= level["min_points"]:
            idx = i
        else:
            break
    current = LEVELS[idx]
    nxt = LEVELS[idx + 1] if idx + 1 < len(LEVELS) else None
    if nxt is None:
        return {
            "level": dict(current),
            "next_level": None,
            "points_to_next": 0,
            "progress": 1.0,
        }
    span = nxt["min_points"] - current["min_points"]
    progress = (pts - current["min_points"]) / span if span > 0 else 1.0
    return {
        "level": dict(current),
        "next_level": dict(nxt),
        "points_to_next": max(0, int(nxt["min_points"]) - pts),
        "progress": round(min(1.0, max(0.0, progress)), 4),
    }


def _badges_for(metrics: dict[str, int]) -> list[dict]:
    result = []
    for badge in BADGES:
        current = max(0, int(metrics.get(badge["metric"], 0)))
        target = int(badge["target"])
        result.append({
            "code": badge["code"],
            "name": badge["name"],
            "description": badge["description"],
            "icon": badge["icon"],
            "earned": current >= target,
            "current": min(current, target),
            "target": target,
            "progress": round(min(current, target) / target, 4) if target > 0 else 1.0,
        })
    return result


def get_gamification_summary(db: Session, user_id: str) -> dict:
    rows = db.execute(
        select(
            ContributionEvent.action,
            func.count(ContributionEvent.id),
            func.coalesce(func.sum(ContributionEvent.points), 0),
        )
        .where(ContributionEvent.user_id == str(user_id))
        .group_by(ContributionEvent.action)
    ).all()
    points = 0
    toilets_added = 0
    verifications = 0
    contributions = 0
    for action, count, total in rows:
        cnt = int(count or 0)
        points += int(total or 0)
        contributions += cnt
        if action == ACTION_TOILET_ADDED:
            toilets_added += cnt
        elif action == ACTION_TOILET_VERIFIED:
            verifications += cnt
    summary = {
        "points": points,
        "toilets_added": toilets_added,
        "verifications": verifications,
        "contributions": contributions,
        **_level_progress(points),
        "badges": _badges_for({
            "contributions": contributions,
            "verifications": verifications,
            "points": points,
        }),
        "points_rules": points_rules(),
    }
    return summary


def record_contribution(
    db: Session,
    *,
    user_id: str,
    action: str,
    toilet_id,
    province_code: int | None = None,
    province_name: str | None = None,
) -> tuple[ContributionEvent, bool]:
    """Ghi 1 sự kiện đóng góp; idempotent theo (user, action, toilet)."""
    if action not in POINT_VALUES:
        raise ValueError(f"unsupported contribution action: {action}")
    uid = str(user_id)
    tid = toilet_id if isinstance(toilet_id, uuid.UUID) else uuid.UUID(str(toilet_id))
    existing = db.execute(
        select(ContributionEvent).where(
            ContributionEvent.user_id == uid,
            ContributionEvent.action == action,
            ContributionEvent.toilet_id == tid,
        )
    ).scalars().first()
    if existing is not None:
        return existing, False
    event = ContributionEvent(
        user_id=uid,
        action=action,
        points=POINT_VALUES[action],
        toilet_id=tid,
        province_code=province_code,
        province_name=(province_name or "").strip()[:255] or None,
    )
    db.add(event)
    db.flush()
    return event, True


def toilet_coordinates(db: Session, toilet_id) -> tuple[float | None, float | None]:
    """Toạ độ toilet chỉ đọc trực tiếp PostGIS trên PostgreSQL; SQLite test bỏ qua."""
    try:
        bind = db.get_bind()
        dialect = getattr(bind, "dialect", None)
        if getattr(dialect, "name", None) != "postgresql":
            return None, None
        row = db.execute(
            text(
                "SELECT ST_Y(location::geometry) AS latitude, "
                "ST_X(location::geometry) AS longitude "
                "FROM toilets WHERE id = :id"
            ),
            {"id": str(toilet_id)},
        ).mappings().first()
        if row and row["latitude"] is not None and row["longitude"] is not None:
            return float(row["latitude"]), float(row["longitude"])
    except Exception:
        return None, None
    return None, None


def _distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius_km = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return radius_km * 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def resolve_province(
    db: Session,
    address: str | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
) -> tuple[int | None, str | None]:
    """Xác định tỉnh/thành offline từ địa chỉ, fallback theo toạ độ gần nhất."""
    try:
        provinces = db.execute(
            select(Province).order_by(Province.codename, Province.code)
        ).scalars().all()
    except Exception:
        return None, None
    if not provinces:
        return None, None

    by_canonical: dict[str, Province] = {}
    for province in provinces:
        canonical = _strip_admin_prefix(province.name)
        if canonical:
            by_canonical.setdefault(canonical, province)
        if province.codename:
            codename = _strip_admin_prefix(province.codename.replace("_", " "))
            if codename:
                by_canonical.setdefault(codename, province)

    normalized_address = _fold(address)
    if normalized_address:
        padded = f" {normalized_address} "
        candidates: list[tuple[str, Province]] = [
            (phrase, province) for phrase, province in by_canonical.items()
            if len(phrase) >= 3
        ]
        for alias, target in _PROVINCE_ALIASES.items():
            province = by_canonical.get(target)
            if province is not None and len(alias) >= 3:
                candidates.append((alias, province))
        best_score: tuple[int, int] | None = None
        best_province: Province | None = None
        for phrase, province in candidates:
            needle = f" {phrase} "
            start = padded.find(needle)
            while start != -1:
                end = start + len(needle) - 1
                score = (end, len(phrase))
                if best_score is None or score > best_score:
                    best_score = score
                    best_province = province
                start = padded.find(needle, start + 1)
        if best_province is not None:
            return best_province.code, best_province.name

    if latitude is None or longitude is None:
        return None, None
    try:
        lat, lng = float(latitude), float(longitude)
    except (TypeError, ValueError):
        return None, None
    nearest: Province | None = None
    nearest_km = float("inf")
    for province in provinces:
        if province.latitude is None or province.longitude is None:
            continue
        dist = _distance_km(lat, lng, float(province.latitude), float(province.longitude))
        if dist < nearest_km:
            nearest, nearest_km = province, dist
    if nearest is None:
        return None, None
    return nearest.code, nearest.name


def _display_name_for(db: Session, user_id: str, names: dict[str, str]) -> str:
    key = str(user_id)
    if key in names:
        return names[key]
    try:
        uid = uuid.UUID(key)
    except (ValueError, AttributeError):
        return ANONYMOUS_NAME
    try:
        name = db.execute(select(User.name).where(User.id == uid)).scalar_one_or_none()
    except Exception:
        name = None
    if name and str(name).strip():
        return str(name).strip()[:60]
    return ANONYMOUS_NAME


# For my_ranking only (a single user outside the limited rows).


def get_leaderboard(
    db: Session,
    *,
    user_id: str | None = None,
    province_code: int | None = None,
    national: bool = False,
    limit: int = 50,
) -> dict:
    province_rows = db.execute(
        select(Province).order_by(Province.codename, Province.code)
    ).scalars().all()
    province_names: dict[int, str] = {}
    province_codenames: dict[int, str] = {}
    for province in province_rows:
        province_names[int(province.code)] = province.name
        province_codenames[int(province.code)] = province.codename or ""

    total_rows = db.execute(
        select(
            ContributionEvent.province_code,
            func.max(ContributionEvent.province_name),
            func.coalesce(func.sum(ContributionEvent.points), 0),
            func.count(ContributionEvent.id),
        )
        .where(ContributionEvent.province_code.is_not(None))
        .group_by(ContributionEvent.province_code)
    ).all()
    event_totals: dict[int, dict] = {}
    for code, name, points, count in total_rows:
        c = int(code)
        event_totals[c] = {
            "name": name,
            "points": int(points or 0),
            "contributions": int(count or 0),
        }

    all_codes = sorted(set(province_names) | set(event_totals))
    selected_code: int | None = None
    if not national:
        if province_code is not None:
            if int(province_code) not in all_codes:
                raise LookupError("province not found")
            selected_code = int(province_code)
        else:
            ranked_codes = sorted(
                all_codes,
                key=lambda code: (
                    -int(event_totals.get(code, {}).get("points", 0)),
                    province_codenames.get(code, ""),
                    province_names.get(code) or event_totals.get(code, {}).get("name") or "",
                    code,
                ),
            )
            selected_code = ranked_codes[0] if ranked_codes else None

    province_options = []
    for code in sorted(
        all_codes,
        key=lambda code: (
            -int(event_totals.get(code, {}).get("points", 0)),
            province_codenames.get(code, ""),
            province_names.get(code) or event_totals.get(code, {}).get("name") or "",
            code,
        ),
    ):
        totals = event_totals.get(code, {})
        name = (
            province_names.get(code)
            or totals.get("name")
            or f"Tỉnh/thành {code}"
        )
        province_options.append({
            "code": code,
            "name": name,
            "points": int(totals.get("points", 0)),
            "contributions": int(totals.get("contributions", 0)),
        })

    selected_name = None
    if selected_code is not None:
        selected_name = (
            province_names.get(selected_code)
            or event_totals.get(selected_code, {}).get("name")
            or f"Tỉnh/thành {selected_code}"
        )

    points_sum = func.coalesce(func.sum(ContributionEvent.points), 0).label("points")
    added_sum = func.coalesce(
        func.sum(case((ContributionEvent.action == ACTION_TOILET_ADDED, 1), else_=0)),
        0,
    ).label("toilets_added")
    verified_sum = func.coalesce(
        func.sum(case((ContributionEvent.action == ACTION_TOILET_VERIFIED, 1), else_=0)),
        0,
    ).label("verifications")
    contribution_count = func.count(ContributionEvent.id).label("contributions")

    rows = []
    total = 0
    per_user = None
    if national or selected_code is not None:
        per_user_query = select(
            ContributionEvent.user_id.label("user_id"),
            points_sum,
            added_sum,
            verified_sum,
            contribution_count,
        )
        if not national:
            per_user_query = per_user_query.where(
                ContributionEvent.province_code == selected_code)
        per_user = per_user_query.group_by(ContributionEvent.user_id).subquery()
        total = int(db.execute(
            select(func.count()).select_from(per_user)
        ).scalar_one() or 0)
        rows = db.execute(
            select(
                per_user.c.user_id,
                per_user.c.points,
                per_user.c.toilets_added,
                per_user.c.verifications,
                per_user.c.contributions,
            )
            .order_by(
                per_user.c.points.desc(),
                per_user.c.toilets_added.desc(),
                per_user.c.verifications.desc(),
                per_user.c.user_id.asc(),
            )
            .limit(limit)
        ).all()

    row_user_ids: dict[str, uuid.UUID] = {}
    for row in rows:
        try:
            row_user_ids[str(row.user_id)] = uuid.UUID(str(row.user_id))
        except (ValueError, AttributeError):
            continue
    names: dict[str, str] = {}
    if row_user_ids:
        for uid, name in db.execute(
            select(User.id, User.name).where(User.id.in_(list(row_user_ids.values())))
        ).all():
            if name and str(name).strip():
                names[str(uid)] = str(name).strip()[:60]
        for uid in row_user_ids:
            names.setdefault(uid, ANONYMOUS_NAME)

    items = []
    prev_points = None
    prev_rank = 0
    for idx, row in enumerate(rows, start=1):
        points = int(row.points or 0)
        rank = idx if points != prev_points else prev_rank
        prev_points, prev_rank = points, rank
        uid = str(row.user_id)
        items.append({
            "rank": rank,
            "display_name": names.get(uid, ANONYMOUS_NAME),
            "is_me": bool(user_id is not None and uid == str(user_id)),
            "points": points,
            "level": _level_progress(points)["level"],
            "toilets_added": int(row.toilets_added or 0),
            "verifications": int(row.verifications or 0),
            "contributions": int(row.contributions or 0),
        })

    my_ranking = None
    if user_id is not None and per_user is not None:
        uid = str(user_id)
        mine_query = select(
            points_sum, added_sum, verified_sum, contribution_count
        ).where(ContributionEvent.user_id == uid)
        if not national:
            mine_query = mine_query.where(
                ContributionEvent.province_code == selected_code)
        mine = db.execute(mine_query).one()
        my_points = int(mine.points or 0)
        if my_points > 0:
            higher = int(db.execute(
                select(func.count()).select_from(per_user).where(
                    per_user.c.points > my_points)
            ).scalar_one() or 0)
            my_ranking = {
                "rank": higher + 1,
                "display_name": _display_name_for(db, uid, names),
                "is_me": True,
                "points": my_points,
                "level": _level_progress(my_points)["level"],
                "toilets_added": int(mine.toilets_added or 0),
                "verifications": int(mine.verifications or 0),
                "contributions": int(mine.contributions or 0),
            }

    if national:
        total_points = int(db.execute(
            select(func.coalesce(func.sum(ContributionEvent.points), 0))
        ).scalar_one() or 0)
    elif selected_code is not None:
        total_points = int(event_totals.get(selected_code, {}).get("points", 0))
    else:
        total_points = 0

    return {
        "scope": "national" if national else "province",
        "province": (
            {"code": selected_code, "name": selected_name}
            if selected_code is not None else None
        ),
        "provinces": province_options,
        "items": items,
        "total": total,
        "total_points": total_points,
        "limit": limit,
        "my_ranking": my_ranking,
        "points_rules": points_rules(),
    }
