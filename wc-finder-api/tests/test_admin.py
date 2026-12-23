"""Admin takedown: ẩn khi ADMIN_TOKEN rỗng, 401 khi sai token, happy paths."""
import uuid

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

TOKEN = "admin-secret-token-abc123"


def _settings(monkeypatch, token=TOKEN):
    import app.api.routes.admin as admin_routes
    from app.core import config

    st = config.Settings(_env_file=None)
    st.ADMIN_TOKEN = token
    monkeypatch.setattr(admin_routes, "get_settings", lambda: st)
    return st


def _hdr(token=TOKEN):
    return {"X-Admin-Token": token}


def _db_dep(TestingSession):
    def override_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()
    return override_db


def test_admin_disabled_when_token_unset(monkeypatch):
    _settings(monkeypatch, token="")
    tid = uuid.uuid4()
    r = client.get("/api/v1/admin/reports")
    assert r.status_code == 404
    r2 = client.post(f"/api/v1/admin/toilets/{tid}/status",
                     json={"status": "HIDDEN"})
    assert r2.status_code == 404
    # Kể cả gửi token bất kỳ cũng 404 (không lộ endpoint).
    r3 = client.get("/api/v1/admin/reports", headers=_hdr("anything"))
    assert r3.status_code == 404


def test_admin_wrong_or_missing_token_401(monkeypatch):
    _settings(monkeypatch)
    assert client.get("/api/v1/admin/reports").status_code == 401
    assert client.get("/api/v1/admin/reports",
                      headers=_hdr("wrong-token")).status_code == 401
    # Token không phải ASCII (gửi dạng bytes) vẫn 401, không TypeError.
    r_non_ascii = client.get("/api/v1/admin/reports",
                             headers={"X-Admin-Token": "ü-token".encode("utf-8")})
    assert r_non_ascii.status_code == 401
    tid = uuid.uuid4()
    assert client.post(f"/api/v1/admin/toilets/{tid}/status",
                       json={"status": "HIDDEN"}).status_code == 401
    assert client.delete(f"/api/v1/admin/reviews/{uuid.uuid4()}").status_code == 401
    assert client.post(f"/api/v1/admin/photos/{uuid.uuid4()}/status",
                       json={"status": "HIDDEN"}).status_code == 401


def test_admin_list_open_reports(monkeypatch, sqlite_session_factory, db_override):
    from app.models.report import Report

    _settings(monkeypatch)
    TestingSession = sqlite_session_factory([Report.__table__])
    toilet_id = uuid.uuid4()
    db = TestingSession()
    db.add_all([
        Report(toilet_id=toilet_id, user_id="u1", type="WRONG_INFO",
               comment="Sai địa chỉ", status="OPEN"),
        Report(toilet_id=toilet_id, user_id="u2", type="CLOSED_TOILET",
               comment="Đóng cửa", status="OPEN"),
        Report(toilet_id=toilet_id, user_id="u3", type="SPAM",
               comment="Đã xử lý", status="RESOLVED"),
    ])
    db.commit()
    db.close()
    db_override(_db_dep(TestingSession))
    r = client.get("/api/v1/admin/reports", headers=_hdr())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == 2
    assert {i["comment"] for i in body["items"]} == {"Sai địa chỉ", "Đóng cửa"}
    assert all(i["status"] == "OPEN" for i in body["items"])
    assert all(i["toilet_id"] == str(toilet_id) for i in body["items"])


class _FakeToilet:
    def __init__(self, tid):
        self.id = tid
        self.status = "ACTIVE"
        self.verification_status = "UNVERIFIED"


class _FakeDB:
    def __init__(self, toilet):
        self.toilet = toilet
        self.committed = False

    def get(self, model, ident):
        from app.models.toilet import Toilet
        if model is Toilet and ident == self.toilet.id:
            return self.toilet
        return None

    def commit(self):
        self.committed = True


def test_admin_set_toilet_status_hides_toilet(monkeypatch, db_override):
    import app.api.routes.admin as admin_routes

    _settings(monkeypatch)
    invalidations = []
    monkeypatch.setattr(admin_routes, "invalidate_nearby_cache",
                        lambda: invalidations.append(1) or 1)
    toilet = _FakeToilet(uuid.uuid4())
    fake_db = _FakeDB(toilet)
    db_override(fake_db)
    r = client.post(f"/api/v1/admin/toilets/{toilet.id}/status",
                    json={"status": "HIDDEN"}, headers=_hdr())
    assert r.status_code == 200, r.text
    assert r.json() == {
        "id": str(toilet.id), "status": "HIDDEN",
        "verification_status": "UNVERIFIED",
    }
    assert toilet.status == "HIDDEN"
    assert fake_db.committed is True
    assert invalidations == [1]

    # Đổi verification_status riêng cũng được.
    r2 = client.post(f"/api/v1/admin/toilets/{toilet.id}/status",
                     json={"verification_status": "ADMIN_VERIFIED"}, headers=_hdr())
    assert r2.status_code == 200
    assert toilet.verification_status == "ADMIN_VERIFIED"
    assert toilet.status == "HIDDEN"

    # Giá trị không hợp lệ / body rỗng -> 422.
    assert client.post(f"/api/v1/admin/toilets/{toilet.id}/status",
                       json={"status": "DELETED"}, headers=_hdr()).status_code == 422
    assert client.post(f"/api/v1/admin/toilets/{toilet.id}/status",
                       json={}, headers=_hdr()).status_code == 422
    # Toilet không tồn tại -> 404; id rác -> 404.
    assert client.post(f"/api/v1/admin/toilets/{uuid.uuid4()}/status",
                       json={"status": "HIDDEN"}, headers=_hdr()).status_code == 404
    assert client.post("/api/v1/admin/toilets/not-a-uuid/status",
                       json={"status": "HIDDEN"}, headers=_hdr()).status_code == 404


def test_hidden_toilet_detail_returns_404_and_queries_filter_status():
    from app import repositories
    from app.api.routes import toilets as toilets_routes
    from app.models.toilet import Toilet
    import uuid as _uuid

    class HiddenDB:
        def get(self, model, ident):
            if model is Toilet:
                t = Toilet(name="Hidden", verification_status="UNVERIFIED")
                t.id = _uuid.uuid4()
                t.status = "HIDDEN"
                return t
            return None

    from app.core.database import get_db
    app.dependency_overrides[get_db] = lambda: HiddenDB()
    try:
        r = client.get(f"/api/v1/toilets/{uuid.uuid4()}")
        assert r.status_code == 404, r.text
    finally:
        app.dependency_overrides.pop(get_db, None)

    repo_src = (
        __import__("pathlib").Path(repositories.toilet_repository.__file__).read_text()
    )
    assert repo_src.count("status = 'ACTIVE'") >= 4
    # Chắc chắn detail route không lộ toilet HIDDEN.
    assert "not in (None, \"ACTIVE\")" in (
        __import__("pathlib").Path(toilets_routes.__file__).read_text()
    )


def test_admin_delete_review(monkeypatch, sqlite_session_factory, db_override):
    import app.api.routes.admin as admin_routes
    from app.models.review import Review
    from sqlalchemy import func, select

    _settings(monkeypatch)
    recalc_calls = []
    monkeypatch.setattr(admin_routes, "recalc_toilets_ratings",
                        lambda db, ids: recalc_calls.append([str(i) for i in ids]))
    monkeypatch.setattr(admin_routes, "invalidate_nearby_cache", lambda: 1)
    TestingSession = sqlite_session_factory([Review.__table__])
    toilet_id = uuid.uuid4()
    db = TestingSession()
    review = Review(toilet_id=toilet_id, user_id="spammer",
                    rating=1, cleanliness=1, comment="spam")
    db.add(review)
    db.commit()
    rid = str(review.id)
    db.close()
    db_override(_db_dep(TestingSession))

    # Sai token -> 401, không xoá.
    assert client.delete(f"/api/v1/admin/reviews/{rid}").status_code == 401
    r = client.delete(f"/api/v1/admin/reviews/{rid}", headers=_hdr())
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True}
    assert recalc_calls == [[str(toilet_id)]]
    db = TestingSession()
    left = db.execute(select(func.count()).select_from(Review)).scalar_one()
    db.close()
    assert left == 0
    # Xoá lại lần nữa / id rác -> 404.
    assert client.delete(f"/api/v1/admin/reviews/{rid}", headers=_hdr()).status_code == 404
    assert client.delete("/api/v1/admin/reviews/not-a-uuid",
                         headers=_hdr()).status_code == 404


def test_admin_set_photo_status(monkeypatch, sqlite_session_factory, db_override):
    _settings(monkeypatch)
    from app.models.photo import ToiletPhoto
    from sqlalchemy import select

    TestingSession = sqlite_session_factory([ToiletPhoto.__table__])
    db = TestingSession()
    photo = ToiletPhoto(toilet_id=uuid.uuid4(), user_id="u1",
                        url=f"toilets/{uuid.uuid4()}.jpg", status="ACTIVE")
    db.add(photo)
    db.commit()
    pid = str(photo.id)
    db.close()
    db_override(_db_dep(TestingSession))

    r = client.post(f"/api/v1/admin/photos/{pid}/status",
                    json={"status": "HIDDEN"}, headers=_hdr())
    assert r.status_code == 200, r.text
    assert r.json() == {"id": pid, "status": "HIDDEN"}
    db = TestingSession()
    row = db.execute(select(ToiletPhoto).where(ToiletPhoto.id == photo.id)).scalar_one()
    db.close()
    assert row.status == "HIDDEN"
    # Status rác -> 422.
    assert client.post(f"/api/v1/admin/photos/{pid}/status",
                       json={"status": "NOPE"}, headers=_hdr()).status_code == 422
    # Không tồn tại -> 404.
    assert client.post(f"/api/v1/admin/photos/{uuid.uuid4()}/status",
                       json={"status": "DELETED"}, headers=_hdr()).status_code == 404
