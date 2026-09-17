# wc-finder-api/tests/test_cache_osm.py
def test_osm_tag_mapping():
    from app.workers.osm_import import map_tags
    assert map_tags({"fee": "no", "wheelchair": "yes"})["is_free"] is True

def test_cache_key():
    from app.core.cache import cache_key
    assert "nearby:" in cache_key(10.77, 106.70, "free=1")


def test_province_cache_keys_and_ttl():
    from app.core import cache as c
    assert c.PROVINCE_CACHE_TTL == 24 * 3600
    assert c.province_list_key(None).startswith("provinces:list:")
    # search normalize: case/space-insensitive
    assert c.province_list_key(" HCM ") == c.province_list_key("hcm")
    assert c.wards_list_key(79, None, 200).startswith("provinces:79:wards:")
    assert c.ward_detail_key(26737) == "wards:26737"


def test_province_list_cached(monkeypatch):
    from app.api.routes import provinces as pr
    calls = {"n": 0}

    class FakeDB:
        def execute(self, stmt):
            calls["n"] += 1

            class R:
                def scalars(self):
                    class S:
                        def all(self):
                            return []
                    return S()
            return R()

    monkeypatch.setattr(pr, "cache_get", lambda k: {"items": [], "total": 0})
    monkeypatch.setattr(pr, "cache_set", lambda *a, **k: None)
    # db không bao giờ được chạm khi cache hit
    resp = pr.list_provinces.__wrapped__(None, None, FakeDB())
    assert resp == {"items": [], "total": 0}
    assert calls["n"] == 0
