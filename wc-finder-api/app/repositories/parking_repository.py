import math

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.parking import Parking

EARTH_RADIUS_M = 6_371_000.0
METERS_PER_DEGREE = 111_320.0
MAX_NEARBY_RESULTS = 5


def distance_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lng / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def nearby_parkings(
    db: Session,
    lat: float,
    lng: float,
    mode: str,
    radius_m: int = 500,
    limit: int = MAX_NEARBY_RESULTS,
) -> list[dict]:
    if mode not in {"motorbike", "car"}:
        raise ValueError("unsupported parking mode")

    lat_delta = radius_m / METERS_PER_DEGREE
    lng_delta = radius_m / (
        METERS_PER_DEGREE * max(math.cos(math.radians(lat)), 1e-6)
    )
    kinds = ("motorbike", "mixed") if mode == "motorbike" else ("car", "mixed")

    stmt = select(Parking).where(
        Parking.status == "ACTIVE",
        Parking.kind.in_(kinds),
        Parking.latitude >= max(-90.0, lat - lat_delta),
        Parking.latitude <= min(90.0, lat + lat_delta),
    )
    if lng_delta < 180:
        min_lng = lng - lng_delta
        max_lng = lng + lng_delta
        if min_lng < -180:
            stmt = stmt.where(
                or_(
                    Parking.longitude >= min_lng + 360,
                    Parking.longitude <= max_lng,
                )
            )
        elif max_lng > 180:
            stmt = stmt.where(
                or_(
                    Parking.longitude >= min_lng,
                    Parking.longitude <= max_lng - 360,
                )
            )
        else:
            stmt = stmt.where(
                Parking.longitude >= min_lng,
                Parking.longitude <= max_lng,
            )

    ranked: list[tuple[float, str, Parking]] = []
    for parking in db.scalars(stmt).all():
        distance = distance_meters(lat, lng, parking.latitude, parking.longitude)
        if distance > radius_m:
            continue
        ranked.append((distance, str(parking.id), parking))
    ranked.sort(key=lambda row: (row[0], row[1]))

    items: list[dict] = []
    for distance, parking_id, parking in ranked[:limit]:
        items.append(
            {
                "id": parking_id,
                "name": parking.name,
                "address": parking.address,
                "latitude": parking.latitude,
                "longitude": parking.longitude,
                "distanceMeters": max(0, round(distance)),
                "kind": parking.kind,
                "fee": parking.fee,
                "covered": parking.covered,
                "capacity": parking.capacity,
            }
        )
    return items
