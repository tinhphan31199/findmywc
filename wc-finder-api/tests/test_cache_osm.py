# wc-finder-api/tests/test_cache_osm.py
def test_osm_tag_mapping():
    from app.workers.osm_import import map_tags
    assert map_tags({"fee": "no", "wheelchair": "yes"})["is_free"] is True

def test_cache_key():
    from app.core.cache import cache_key
    assert "nearby:" in cache_key(10.77, 106.70, "free=1")
