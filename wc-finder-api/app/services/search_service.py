# wc-finder-api/app/services/search_service.py
import re
from datetime import datetime, timezone

# Spec section 23 weights.
WEIGHTS = {
    "distance": 0.40,
    "open": 0.20,
    "rating": 0.15,
    "verification": 0.15,
    "freshness": 0.10,
}

VERIFICATION_SCORES = {
    "ADMIN_VERIFIED": 1.0,
    "COMMUNITY_VERIFIED": 0.7,
    "UNVERIFIED": 0.3,
    "REPORTED": 0.1,
    "CLOSED": 0.0,
}

FRESHNESS_WINDOW_DAYS = 30


def to_walking_minutes(distance_m: float) -> float:
    return round(distance_m / 80, 1)


def is_open_now(is_open_24h, opening_hours, now=None):
    """Hours-aware open state. True/False when determinable, else None.

    Supports: is_open_24h flag, "24/7", "HH:MM-HH:MM" (incl. overnight
    ranges like "20:00-02:00"). OSM day-prefixed rules ("Mo-Fr 08:00-20:00")
    are not parsed -> None (unknown, caller keeps existing value).
    """
    if is_open_24h:
        return True
    if not opening_hours:
        return None
    oh = str(opening_hours).strip().lower()
    if oh in ("24/7", "24h", "24 hours", "open", "yes"):
        return True
    if oh in ("closed", "off", "no"):
        return False
    m = re.match(r"^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$", oh)
    if not m:
        return None
    try:
        h1, m1, h2, m2 = (int(g) for g in m.groups())
        if not (0 <= h1 <= 23 and 0 <= h2 <= 23 and 0 <= m1 <= 59 and 0 <= m2 <= 59):
            return None
    except ValueError:
        return None
    now = now or datetime.now(timezone.utc)
    cur = now.hour * 60 + now.minute
    start = h1 * 60 + m1
    end = h2 * 60 + m2
    if start <= end:
        return start <= cur < end
    return cur >= start or cur < end  # overnight range


def _freshness_score(last_verified_at, now=None) -> float:
    if not last_verified_at:
        return 0.0
    try:
        ts = last_verified_at
        if isinstance(ts, str):
            ts = datetime.fromisoformat(ts)
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        now = now or datetime.now(timezone.utc)
        age_days = max(0.0, (now - ts).total_seconds() / 86400)
        return max(0.0, 1.0 - age_days / FRESHNESS_WINDOW_DAYS)
    except (ValueError, TypeError, OverflowError):
        return 0.0


def rank_score(item: dict, radius_m: int, now=None) -> float:
    """Weighted smart score in [0, 1]. Higher is better. Tolerates missing keys."""
    dist = item.get("distance_meters") or 0
    try:
        distance_score = max(0.0, 1.0 - float(dist) / max(1, radius_m))
    except (TypeError, ValueError):
        distance_score = 0.0
    open_score = 1.0 if item.get("open_now") is True else 0.0
    try:
        rating = item.get("rating")
        rating_score = float(rating) / 5.0 if rating is not None else 0.5
    except (TypeError, ValueError):
        rating_score = 0.5
    verification_score = VERIFICATION_SCORES.get(item.get("verification_status"), 0.3)
    freshness_score = _freshness_score(item.get("last_verified_at"), now)
    return round(
        WEIGHTS["distance"] * distance_score
        + WEIGHTS["open"] * open_score
        + WEIGHTS["rating"] * rating_score
        + WEIGHTS["verification"] * verification_score
        + WEIGHTS["freshness"] * freshness_score,
        4,
    )


def apply_open_filter(items: list, open_now):
    """Tighten the SQL pre-filter using the hours-aware resolved `open_now`.

    Items with unknown state (None) are kept (fail-open); only items proven
    to contradict the requested state are dropped.
    """
    if open_now is None:
        return items
    wanted = bool(open_now)
    return [it for it in items
            if it.get("open_now") is None or bool(it.get("open_now")) == wanted]


def rank_items(items: list, radius_m: int, sort: str = "distance", now=None) -> list:
    """Order nearby items. 'distance' keeps SQL order; 'rating' sorts by rating
    desc (nulls last, distance tiebreak); anything else uses the smart score."""
    if sort == "distance":
        return items
    if sort == "rating":
        return sorted(
            items,
            key=lambda it: (
                0 if it.get("rating") is not None else 1,
                -(it.get("rating") or 0),
                it.get("distance_meters") or 0,
            ),
        )
    scored = [(rank_score(it, radius_m, now), it.get("distance_meters") or 0, it) for it in items]
    scored.sort(key=lambda t: (-t[0], t[1]))
    return [it for _, _, it in scored]
