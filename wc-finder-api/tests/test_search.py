# wc-finder-api/tests/test_search.py
def test_walking_minutes_formula():
    from app.services.search_service import to_walking_minutes
    assert to_walking_minutes(160) == 2.0
