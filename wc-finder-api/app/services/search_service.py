# wc-finder-api/app/services/search_service.py
def to_walking_minutes(distance_m: float) -> float:
    return round(distance_m / 80, 1)
