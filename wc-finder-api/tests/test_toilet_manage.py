"""API thêm / cập nhật / xoá toilet (không cần đăng nhập) — kèm ảnh địa điểm,
review và ảnh thảo luận.

DB test: SQLite in-memory thật cho bảng con (toilet_photos, reviews, reports);
bảng toilets dùng PostGIS Geography nên không tạo được trên SQLite -> giữ
stub Toilet trong dict (ToiletStoreDB), các thao tác ORM với bảng con vẫn đi
qua session SQLite thật."""
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models.gamification import ContributionEvent, ToiletVerification
from app.models.photo import ToiletPhoto
from app.models.province import Province, Ward
from app.models.report import Report
from app.models.review import Review
from app.models.toilet import Toilet
from app.models.user import User


@pytest.fixture(autouse=True)
def _disable_rate_limit():
    from app.core.rate_limit import limiter

    prev = limiter.enabled
    limiter.enabled = False
    try:
        yield
    finally:
        limiter.enabled = prev


_TOILET_ATTRS = (
    "name", "address", "ward", "landmarks", "content", "toilet_type", "gender", "is_free", "is_open_24h",
    "opening_hours", "opening_time", "closing_time", "wheelchair", "baby_changing",
    "bidet", "shower", "has_parking", "rating", "cleanliness_score", "review_count",
    "verification_status", "status", "source", "source_id", "created_by",
    "created_at", "updated_at", "last_verified_at", "location",
)


class ToiletStoreDB:
    """Toilet: dict trong test; bảng con: session SQLite thật."""

    def __init__(self, session, toilets: dict):
        self.session = session
        self.toilets = toilets
        self._pending_add: dict = {}
        self._pending_del: set = set()
        # Snapshot để rollback trả object về trạng thái cũ (DB thật expire/reload).
        self._snapshot = {
            tid: {a: getattr(t, a, None) for a in _TOILET_ATTRS}
            for tid, t in toilets.items()
        }

    def get(self, model, ident):
        if model is Toilet:
            try:
                key = uuid.UUID(str(ident))
            except (ValueError, AttributeError):
                return None
            if key in self._pending_del:
                return None
            return self._pending_add.get(key) or self.toilets.get(key)
        return self.session.get(model, ident)

    def add(self, obj):
        if isinstance(obj, Toilet):
            if getattr(obj, "id", None) is None:
                obj.id = uuid.uuid4()
            self._pending_add[obj.id] = obj
        else:
            self.session.add(obj)

    def delete(self, obj):
        if isinstance(obj, Toilet):
            self._pending_add.pop(obj.id, None)
            self._pending_del.add(obj.id)
        else:
            self.session.delete(obj)

    def execute(self, *a, **k):
        return self.session.execute(*a, **k)

    def flush(self):
        self.session.flush()

    def commit(self):
        self.session.commit()
        self.toilets.update(self._pending_add)
        for key in self._pending_del:
            self.toilets.pop(key, None)
        self._pending_add.clear()
        self._pending_del.clear()

    def rollback(self):
        self.session.rollback()
        for key, values in self._snapshot.items():
            t = self.toilets.get(key)
            if t is not None:
                for attr, val in values.items():
                    setattr(t, attr, val)
        self._pending_add.clear()
        self._pending_del.clear()

    def close(self):
        self.session.close()

    def __getattr__(self, name):
        return getattr(self.session, name)


@pytest.fixture
def store(sqlite_session_factory, db_override, monkeypatch):
    from app.api.routes import toilets as toilets_routes
    from app.core import security as security_mod
    from app.services import elastic_service

    TestingSession = sqlite_session_factory([
        ToiletPhoto.__table__, Review.__table__, Report.__table__,
        ContributionEvent.__table__, ToiletVerification.__table__,
        Province.__table__, Ward.__table__, User.__table__,
    ])
    toilets: dict = {}

    def override_db():
        s = TestingSession()
        try:
            yield ToiletStoreDB(s, toilets)
        finally:
            s.close()

    db_override(override_db)
    monkeypatch.setattr(toilets_routes, "search_nearby", lambda *a, **k: [])
    monkeypatch.setattr(toilets_routes, "invalidate_nearby_cache", lambda: 1)
    monkeypatch.setattr(elastic_service, "enabled", lambda: False)
    monkeypatch.setattr(security_mod, "token_revoked_at", lambda uid: None)
    return SimpleNamespace(toilets=toilets, Session=TestingSession)


def make_toilet(tid=None, **kw) -> Toilet:
    defaults = dict(
        id=tid or uuid.uuid4(),
        name="WC Test", address="1 Đường A", ward=None, landmarks=None, content=None,
        toilet_type="PUBLIC", gender="UNISEX", is_free=True,
        is_open_24h=False, opening_hours="07:00-22:00",
        opening_time="07:00", closing_time="22:00",
        wheelchair=None, baby_changing=None, bidet=None, shower=None, has_parking=None,
        rating=None, cleanliness_score=None, review_count=0,
        verification_status="UNVERIFIED", status="ACTIVE",
        source="COMMUNITY", source_id=None, created_by="seed",
        created_at=datetime(2026, 1, 1), updated_at=datetime(2026, 1, 1),
        last_verified_at=None,
    )
    defaults.update(kw)
    t = Toilet(**defaults)
    t.location = None
    return t


def seed(store, **kw) -> Toilet:
    t = make_toilet(**kw)
    store.toilets[t.id] = t
    return t


def rows(store, model):
    s = store.Session()
    try:
        return s.execute(select(model)).scalars().all()
    finally:
        s.close()


def add_row(store, obj):
    s = store.Session()
    try:
        s.add(obj)
        s.commit()
    finally:
        s.close()


def loc_params(t: Toilet) -> list:
    return list(t.location.compile().params.values())


# --- POST /toilets ---

FULL_CREATE = {
    "name": "  WC Sạch  ",
    "latitude": 10.7769,
    "longitude": 106.7009,
    "address": "12 Lê Lợi, Quận 1",
    "ward": "Phường Bến Nghé",
    "landmarks": "Công viên Tao Đàn, Chợ Bến Thành",
    "content": "Sạch sẽ, có giấy",
    "type": "MALL",
    "gender": "UNISEX",
    "is_free": True,
    "has_parking": True,
    "features": {"wheelchair": True, "baby_changing": True, "bidet": False, "shower": False},
    "opening_hours": "06:00-22:00",
    "is_open_24h": False,
    "source": "GOOGLE_MAPS",
    "source_id": "place-123",
    "photos": [
        {"url": "https://cdn.example/1.jpg", "thumbnail_url": "https://cdn.example/t1.jpg",
         "user_id": "u1"},
        {"url": "https://cdn.example/2.jpg"},
    ],
    "reviews": [
        {
            "user_id": "u1", "rating": 5, "cleanliness": 4, "comment": "Rất sạch",
            "visited_at": "2025-12-01T10:00:00Z",
            "photos": [{"url": "https://cdn.example/rv1.jpg"}],
        },
        {"user_name": "Nguyễn Văn A", "rating": 4, "cleanliness": 4, "comment": "Ổn"},
    ],
}


def test_create_no_auth_full_payload(store, client):
    r = client.post("/api/v1/toilets", json=FULL_CREATE)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["ok"] is True
    tid = uuid.UUID(b["id"])
    assert tid in store.toilets
    t = store.toilets[tid]
    assert t.name == "WC Sạch"
    assert t.address == "12 Lê Lợi, Quận 1" and t.content == "Sạch sẽ, có giấy"
    assert t.ward == "Phường Bến Nghé"
    assert t.landmarks == "Công viên Tao Đàn, Chợ Bến Thành"
    assert b["ward"] == "Phường Bến Nghé"
    assert b["landmarks"] == "Công viên Tao Đàn, Chợ Bến Thành"
    assert t.toilet_type == "MALL" and t.gender == "UNISEX"
    assert t.is_free is True and t.is_open_24h is False
    assert t.opening_hours == "06:00-22:00"
    assert (t.opening_time, t.closing_time) == ("06:00", "22:00")
    assert t.wheelchair is True and t.baby_changing is True
    assert t.bidet is False and t.shower is False
    assert t.has_parking is True and b["has_parking"] is True
    assert t.source == "GOOGLE_MAPS" and t.source_id == "place-123"
    assert t.created_by == "api"
    assert t.status == "ACTIVE" and t.verification_status == "UNVERIFIED"
    assert "POINT(106.7009 10.7769)" in loc_params(t)
    # tổng hợp từ reviews
    assert float(t.rating) == 4.5 and t.review_count == 2
    assert float(t.cleanliness_score) == 4.0
    assert b["rating"] == 4.5 and b["review_count"] == 2 and b["cleanliness_score"] == 4.0
    # ảnh địa điểm
    assert len(b["photos"]) == 2
    p1 = next(p for p in b["photos"] if p["url"] == "https://cdn.example/1.jpg")
    assert p1["user_id"] == "u1" and p1["thumbnail_url"] == "https://cdn.example/t1.jpg"
    assert p1["status"] == "ACTIVE"
    p2 = next(p for p in b["photos"] if p["url"] == "https://cdn.example/2.jpg")
    assert p2["user_id"] == "api"
    # reviews + ảnh thảo luận
    by_uid = {rv["user_id"]: rv for rv in b["reviews"]}
    assert set(by_uid) == {"u1", "google:Nguyễn Văn A"}
    assert by_uid["u1"]["rating"] == 5 and by_uid["u1"]["cleanliness"] == 4
    assert by_uid["u1"]["comment"] == "Rất sạch"
    assert [p["url"] for p in by_uid["u1"]["photos"]] == ["https://cdn.example/rv1.jpg"]
    assert by_uid["google:Nguyễn Văn A"]["photos"] == []
    # DB rows
    db_photos = rows(store, ToiletPhoto)
    assert len(db_photos) == 3
    assert len([p for p in db_photos if p.review_id is None]) == 2
    rv_photo = [p for p in db_photos if p.review_id is not None]
    assert len(rv_photo) == 1 and rv_photo[0].user_id == "u1"
    assert rv_photo[0].toilet_id == tid
    assert len(rows(store, Review)) == 2


def test_create_autopromotes_community_verified(store, client):
    payload = {
        "latitude": 10.7, "longitude": 106.7,
        "reviews": [
            {"user_id": "a", "rating": 4},
            {"user_id": "b", "rating": 5},
            {"user_id": "c", "rating": 3},
        ],
    }
    r = client.post("/api/v1/toilets", json=payload)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["verification_status"] == "COMMUNITY_VERIFIED"
    t = store.toilets[uuid.UUID(b["id"])]
    assert t.last_verified_at is not None
    assert b["rating"] == 4.0 and b["review_count"] == 3


def test_create_explicit_overrides_win(store, client):
    payload = {
        "latitude": 10.7, "longitude": 106.7,
        "rating": 4.25, "cleanliness_score": 4.1, "review_count": 120,
        "verification_status": "ADMIN_VERIFIED", "status": "HIDDEN",
        "created_by": "partner-x",
        "reviews": [{"user_id": "u1", "rating": 1, "comment": "x"}],
    }
    r = client.post("/api/v1/toilets", json=payload)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["rating"] == 4.25 and b["review_count"] == 120
    assert b["cleanliness_score"] == 4.1
    assert b["verification_status"] == "ADMIN_VERIFIED"
    assert b["status"] == "HIDDEN"
    t = store.toilets[uuid.UUID(b["id"])]
    assert t.created_by == "partner-x"
    assert float(t.rating) == 4.25 and t.review_count == 120


def test_create_with_bearer_sets_created_by(store, client):
    from app.core.security import create_token

    uid = str(uuid.uuid4())
    r = client.post("/api/v1/toilets", json={"latitude": 10.7, "longitude": 106.7},
                    headers={"Authorization": f"Bearer {create_token(uid)}"})
    assert r.status_code == 201, r.text
    t = store.toilets[uuid.UUID(r.json()["id"])]
    assert t.created_by == uid
    assert t.name is None
    assert t.verification_status == "UNVERIFIED" and t.source == "COMMUNITY"
    assert r.json()["photos"] == [] and r.json()["reviews"] == []


def test_create_with_bearer_awards_points_and_resolves_province(store, client):
    from app.core.security import create_token

    add_row(store, Province(
        code=79, name="Thành phố Hồ Chí Minh", codename="ho_chi_minh",
        division_type="province", phone_code=28))
    uid = str(uuid.uuid4())
    r = client.post("/api/v1/toilets", json={
        "latitude": 10.7769, "longitude": 106.7009,
        "address": "12 Lê Lợi, Quận 1, TP. Hồ Chí Minh",
    }, headers={"Authorization": f"Bearer {create_token(uid)}"})
    assert r.status_code == 201, r.text
    body = r.json()
    tid = uuid.UUID(body["id"])
    gam = body["gamification"]
    assert gam["action"] == "TOILET_ADDED"
    assert gam["points_awarded"] == 20
    assert gam["points"] == 20
    assert gam["toilets_added"] == 1
    assert gam["contributions"] == 1
    assert gam["level"]["code"] == "EXPLORER"
    assert gam["next_level"]["code"] == "CONTRIBUTOR"
    assert gam["points_to_next"] == 80
    assert gam["progress"] == 0.2
    badges = {b["code"]: b for b in gam["badges"]}
    assert badges["active_contributor"]["name"] == "Người đóng góp tích cực"
    assert badges["active_contributor"]["earned"] is False
    events = rows(store, ContributionEvent)
    assert len(events) == 1
    ev = events[0]
    assert ev.user_id == uid and ev.action == "TOILET_ADDED" and ev.points == 20
    assert ev.toilet_id == tid
    assert ev.province_code == 79
    assert ev.province_name == "Thành phố Hồ Chí Minh"


def test_create_no_auth_or_spoofed_creator_gets_no_points(store, client):
    from app.core.security import create_token

    # Không token -> không có sự kiện/gamification.
    r = client.post("/api/v1/toilets", json={"latitude": 10.7, "longitude": 106.7})
    assert r.status_code == 201, r.text
    assert "gamification" not in r.json()
    assert rows(store, ContributionEvent) == []

    # Token hợp lệ nhưng body tự nhận created_by người khác -> không cộng điểm.
    uid = str(uuid.uuid4())
    r = client.post("/api/v1/toilets", json={
        "latitude": 10.8, "longitude": 106.8, "created_by": "someone-else",
    }, headers={"Authorization": f"Bearer {create_token(uid)}"})
    assert r.status_code == 201, r.text
    assert "gamification" not in r.json()
    assert rows(store, ContributionEvent) == []


def test_create_invalid_bearer_falls_back_to_anonymous(store, client):
    r = client.post("/api/v1/toilets", json={"latitude": 10.7, "longitude": 106.7},
                    headers={"Authorization": "Bearer not-a-token"})
    assert r.status_code == 201, r.text
    t = store.toilets[uuid.UUID(r.json()["id"])]
    assert t.created_by == "api"


def test_create_duplicate_409(monkeypatch, store, client):
    from app.api.routes import toilets as toilets_routes

    suggestions = [{"id": "x", "name": "WC gần đó"}]
    monkeypatch.setattr(toilets_routes, "search_nearby", lambda *a, **k: suggestions)
    r = client.post("/api/v1/toilets", json={"latitude": 10.7, "longitude": 106.7})
    assert r.status_code == 409, r.text
    assert r.json() == {"detail": "possible duplicate", "suggestions": suggestions}
    assert store.toilets == {}


def test_create_opening_24_7_and_no_cleanliness(store, client):
    r = client.post("/api/v1/toilets", json={
        "latitude": 10.7, "longitude": 106.7, "opening_hours": "24/7",
        "reviews": [{"user_id": "u1", "rating": 5}],
    })
    assert r.status_code == 201, r.text
    t = store.toilets[uuid.UUID(r.json()["id"])]
    assert (t.opening_time, t.closing_time) == ("00:00", "23:59")
    assert r.json()["cleanliness_score"] is None
    assert r.json()["rating"] == 5.0


def test_create_validation_errors(store, client):
    bad_payloads = [
        {"name": "x"},  # thiếu lat/lng
        {"latitude": 10.7, "longitude": 106.7, "rating": 6},
        {"latitude": 10.7, "longitude": 106.7, "unknown_field": 1},
        {"latitude": 10.7, "longitude": 106.7, "photos": [{"url": "  "}]},
        {"latitude": 10.7, "longitude": 106.7, "reviews": [{"rating": 5}]},  # thiếu id/user
        {"latitude": 10.7, "longitude": 106.7,
         "reviews": [{"user_id": "u", "rating": 5, "visited_at": "2999-01-01T00:00:00Z"}]},
        {"latitude": 10.7, "longitude": 106.7,
         "reviews": [{"user_id": "u", "rating": 5}, {"user_id": "u", "rating": 4}]},
    ]
    for payload in bad_payloads:
        r = client.post("/api/v1/toilets", json=payload)
        assert r.status_code == 422, (payload, r.status_code, r.text)
    assert store.toilets == {}
    assert rows(store, Review) == []
    assert rows(store, ToiletPhoto) == []


# --- PUT/PATCH /toilets/{id} ---

def test_update_requires_no_auth_and_syncs_photos_and_reviews(store, client):
    r = client.post("/api/v1/toilets", json=FULL_CREATE)
    assert r.status_code == 201, r.text
    b = r.json()
    tid = b["id"]
    p1 = next(p for p in b["photos"] if p["url"] == "https://cdn.example/1.jpg")
    p2 = next(p for p in b["photos"] if p["url"] == "https://cdn.example/2.jpg")
    rv1 = next(x for x in b["reviews"] if x["user_id"] == "u1")
    assert any(x["user_id"] == "google:Nguyễn Văn A" for x in b["reviews"])
    rp1 = rv1["photos"][0]

    payload = {
        "name": "WC Mới",
        "features": {"wheelchair": False, "shower": True},
        "photos": [
            {"id": p1["id"], "url": "https://cdn.example/1-new.jpg",
             "thumbnail_url": "https://cdn.example/t1b.jpg"},
            {"url": "https://cdn.example/3.jpg", "user_id": "u9"},
        ],
        "reviews": [
            {"id": rv1["id"], "rating": 4, "cleanliness": 5, "comment": "Đã sửa",
             "photos": [{"id": rp1["id"], "url": rp1["url"]},
                        {"url": "https://cdn.example/rv1b.jpg"}]},
            {"user_id": "u3", "rating": 5, "comment": "Tuyệt",
             "photos": [{"url": "https://cdn.example/rp3.jpg"}]},
        ],
    }
    r = client.put(f"/api/v1/toilets/{tid}", json=payload)
    assert r.status_code == 200, r.text
    b2 = r.json()
    assert b2["ok"] is True and b2["id"] == tid
    assert b2["name"] == "WC Mới"
    # ảnh địa điểm: p1 giữ id/user_id, p2 bị ẩn, ảnh 3 thêm mới
    assert len(b2["photos"]) == 2
    np1 = next(p for p in b2["photos"] if p["url"] == "https://cdn.example/1-new.jpg")
    assert np1["id"] == p1["id"] and np1["user_id"] == "u1"
    assert np1["thumbnail_url"] == "https://cdn.example/t1b.jpg"
    np3 = next(p for p in b2["photos"] if p["url"] == "https://cdn.example/3.jpg")
    assert np3["user_id"] == "u9"
    db_photos = {str(p.id): p for p in rows(store, ToiletPhoto)}
    assert db_photos[p1["id"]].status == "ACTIVE"
    assert db_photos[p2["id"]].status == "DELETED"
    # reviews: rv1 cập nhật giữ id, rv2 bị xoá, u3 thêm mới
    by_uid = {x["user_id"]: x for x in b2["reviews"]}
    assert set(by_uid) == {"u1", "u3"}
    assert by_uid["u1"]["id"] == rv1["id"]
    assert by_uid["u1"]["rating"] == 4 and by_uid["u1"]["cleanliness"] == 5
    assert by_uid["u1"]["comment"] == "Đã sửa"
    assert {p["url"] for p in by_uid["u1"]["photos"]} == {
        rp1["url"], "https://cdn.example/rv1b.jpg"}
    assert [p["url"] for p in by_uid["u3"]["photos"]] == ["https://cdn.example/rp3.jpg"]
    assert len(rows(store, Review)) == 2
    # rating tính lại: (4 + 5) / 2 = 4.5
    assert b2["rating"] == 4.5 and b2["review_count"] == 2
    assert b2["cleanliness_score"] == 5.0
    # field gửi lên được đổi, field không gửi giữ nguyên
    t = store.toilets[uuid.UUID(tid)]
    assert t.wheelchair is False and t.shower is True
    assert t.baby_changing is True and t.bidet is False  # giữ từ seed create
    assert t.address == "12 Lê Lợi, Quận 1"
    assert t.gender == "UNISEX" and t.toilet_type == "MALL"
    assert t.updated_at > datetime(2026, 1, 1)


def test_update_scalars_opening_hours_coords(store, client):
    t = seed(store, opening_hours="07:00-22:00", opening_time="07:00", closing_time="22:00",
             wheelchair=False, baby_changing=True, bidet=True, shower=True)
    r = client.patch(f"/api/v1/toilets/{t.id}", json={
        "name": "  Đổi tên  ", "address": "Đ/C mới", "content": "Mô tả",
        "type": "CAFE", "gender": "FEMALE", "is_free": False, "is_open_24h": True,
        "source": "OSM", "source_id": " node-9 ", "status": "HIDDEN",
        "verification_status": "ADMIN_VERIFIED",
        "rating": 4.5, "cleanliness_score": 4.0, "review_count": 9,
        "opening_hours": "08:30-21:00",
        "latitude": 10.5, "longitude": 106.8,
    })
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["name"] == "Đổi tên" and b["address"] == "Đ/C mới" and b["content"] == "Mô tả"
    assert b["status"] == "HIDDEN" and b["verification_status"] == "ADMIN_VERIFIED"
    assert b["source"] == "OSM" and b["source_id"] == "node-9"
    assert b["rating"] == 4.5 and b["review_count"] == 9 and b["cleanliness_score"] == 4.0
    assert t.name == "Đổi tên" and t.toilet_type == "CAFE" and t.gender == "FEMALE"
    assert t.is_free is False and t.is_open_24h is True
    assert t.opening_hours == "08:30-21:00"
    assert (t.opening_time, t.closing_time) == ("08:30", "21:00")
    assert "POINT(106.8 10.5)" in loc_params(t)
    assert t.updated_at > datetime(2026, 1, 1)


def test_update_has_parking_tri_state_partial(store, client):
    t = seed(store, has_parking=None)
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"has_parking": True})
    assert r.status_code == 200, r.text
    assert t.has_parking is True and r.json()["has_parking"] is True
    # Không gửi has_parking -> giữ nguyên
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"name": "Mới"})
    assert r.status_code == 200, r.text
    assert t.has_parking is True and r.json()["has_parking"] is True
    r = client.put(f"/api/v1/toilets/{t.id}", json={"has_parking": False})
    assert r.status_code == 200, r.text
    assert t.has_parking is False and r.json()["has_parking"] is False
    # Gửi null tường minh -> xoá về chưa rõ
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"has_parking": None})
    assert r.status_code == 200, r.text
    assert t.has_parking is None and r.json()["has_parking"] is None


def test_update_only_name_keeps_everything_else(store, client):
    t = seed(store, name="Gốc", address="Đ/C gốc", wheelchair=True, bidet=True,
             rating=3.5, review_count=7, cleanliness_score=3.25)
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"name": "Mới"})
    assert r.status_code == 200, r.text
    assert t.name == "Mới"
    assert t.address == "Đ/C gốc"
    assert t.wheelchair is True and t.bidet is True
    assert float(t.rating) == 3.5 and t.review_count == 7
    assert float(t.cleanliness_score) == 3.25
    assert t.opening_hours == "07:00-22:00"
    assert (t.opening_time, t.closing_time) == ("07:00", "22:00")


def test_update_ward_and_landmarks_partial_and_clear(store, client):
    t = seed(store, name="Gốc", ward="Phường Cũ", landmarks="Địa danh cũ")
    r = client.patch(f"/api/v1/toilets/{t.id}", json={
        "ward": "  Phường Bến Nghé  ",
        "landmarks": "  Công viên Tao Đàn, Dinh Độc Lập  ",
    })
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["ward"] == "Phường Bến Nghé"
    assert b["landmarks"] == "Công viên Tao Đàn, Dinh Độc Lập"
    assert t.ward == "Phường Bến Nghé"
    assert t.landmarks == "Công viên Tao Đàn, Dinh Độc Lập"
    # Không gửi ward/landmarks -> giữ nguyên
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"name": "Mới"})
    assert r.status_code == 200, r.text
    assert t.ward == "Phường Bến Nghé"
    assert t.landmarks == "Công viên Tao Đàn, Dinh Độc Lập"
    # null / chuỗi rỗng -> xoá về null
    r = client.put(f"/api/v1/toilets/{t.id}", json={
        "ward": None, "landmarks": "   ",
    })
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["ward"] is None and b["landmarks"] is None
    assert t.ward is None and t.landmarks is None


def test_update_null_name_and_clear_features(store, client):
    t = seed(store, name="Tên", wheelchair=True, baby_changing=True, bidet=True, shower=True)
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"name": "   ", "features": None})
    assert r.status_code == 200, r.text
    assert t.name is None
    assert (t.wheelchair, t.baby_changing, t.bidet, t.shower) == (None, None, None, None)
    # đặt lại 1 phần: chỉ field gửi mới đổi
    t.wheelchair = True
    t.shower = True
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"features": {"bidet": True}})
    assert r.status_code == 200, r.text
    assert t.wheelchair is True and t.shower is True and t.bidet is True
    assert t.baby_changing is None


def test_update_opening_hours_derivation(store, client):
    t = seed(store)
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"opening_hours": "24/7"})
    assert r.status_code == 200, r.text
    assert (t.opening_time, t.closing_time) == ("00:00", "23:59")
    # opening_hours rỗng/không parse được -> xoá opening/closing
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"opening_hours": "bogus"})
    assert r.status_code == 200, r.text
    assert t.opening_hours == "bogus" and t.opening_time is None and t.closing_time is None
    # opening_time gửi tường minh thắng giá trị suy ra
    r = client.patch(f"/api/v1/toilets/{t.id}",
                     json={"opening_hours": "09:00-18:00", "opening_time": "10:00"})
    assert r.status_code == 200, r.text
    assert (t.opening_time, t.closing_time) == ("10:00", "18:00")
    # opening_time đơn lẻ không đổi closing_time
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"opening_time": "06:00"})
    assert r.status_code == 200, r.text
    assert (t.opening_time, t.closing_time) == ("06:00", "18:00")


def test_update_coordinates_require_pair(store, client):
    t = seed(store)
    for payload in ({"latitude": 10.5}, {"longitude": 106.5},
                    {"latitude": 10.5, "longitude": None}):
        r = client.patch(f"/api/v1/toilets/{t.id}", json=payload)
        assert r.status_code == 422, (payload, r.text)
    assert t.location is None


def test_update_null_non_nullable_422(store, client):
    t = seed(store)
    for payload in ({"status": None}, {"verification_status": None}, {"source": None}):
        r = client.patch(f"/api/v1/toilets/{t.id}", json=payload)
        assert r.status_code == 422, (payload, r.text)


def test_update_unknown_or_malformed_id_404(store, client):
    r = client.patch(f"/api/v1/toilets/{uuid.uuid4()}", json={"name": "x"})
    assert r.status_code == 404, r.text
    r = client.patch("/api/v1/toilets/khong-phai-uuid", json={"name": "x"})
    assert r.status_code == 404, r.text
    r = client.put("/api/v1/toilets/khong-phai-uuid", json={"name": "x"})
    assert r.status_code == 404, r.text


def test_update_photos_revive_and_hidden(store, client):
    t = seed(store)
    tid = str(t.id)
    # tạo ảnh ban đầu qua PATCH
    r = client.patch(f"/api/v1/toilets/{tid}", json={"photos": [
        {"url": "https://cdn.example/a.jpg"}, {"url": "https://cdn.example/b.jpg"}]})
    assert r.status_code == 200, r.text
    a_id = next(p["id"] for p in r.json()["photos"] if p["url"].endswith("a.jpg"))
    b_id = next(p["id"] for p in r.json()["photos"] if p["url"].endswith("b.jpg"))
    # bỏ b.jpg -> DELETED; a.jpg để HIDDEN
    r = client.patch(f"/api/v1/toilets/{tid}", json={"photos": [
        {"url": "https://cdn.example/a.jpg", "status": "HIDDEN"}]})
    assert r.status_code == 200, r.text
    assert [(p["id"], p["status"]) for p in r.json()["photos"]] == [(a_id, "HIDDEN")]
    db_photos = {str(p.id): p for p in rows(store, ToiletPhoto)}
    assert db_photos[b_id].status == "DELETED"
    assert db_photos[a_id].status == "HIDDEN"
    # gửi lại url cũ: khớp theo url, phục hồi ACTIVE giữ nguyên id
    r = client.patch(f"/api/v1/toilets/{tid}", json={"photos": [
        {"url": "https://cdn.example/b.jpg"}, {"url": "https://cdn.example/a.jpg"}]})
    assert r.status_code == 200, r.text
    got = {p["url"]: (p["id"], p["status"]) for p in r.json()["photos"]}
    assert got["https://cdn.example/b.jpg"] == (b_id, "ACTIVE")
    assert got["https://cdn.example/a.jpg"] == (a_id, "ACTIVE")
    # [] xoá hết (mềm) ảnh địa điểm
    r = client.patch(f"/api/v1/toilets/{tid}", json={"photos": []})
    assert r.status_code == 200, r.text
    assert r.json()["photos"] == []
    assert all(p.status == "DELETED" for p in rows(store, ToiletPhoto)
               if p.toilet_id == t.id and p.review_id is None)


def test_update_photo_errors_rollback(store, client):
    t = seed(store)
    r = client.patch(f"/api/v1/toilets/{str(t.id)}",
                     json={"name": "Không đổi", "photos": [{"url": "https://cdn.example/x.jpg"}]})
    assert r.status_code == 200, r.text
    pid = r.json()["photos"][0]["id"]
    # id ảnh không thuộc toilet này (uuid lạ)
    r = client.patch(f"/api/v1/toilets/{str(t.id)}", json={
        "name": "Phải rollback",
        "photos": [{"id": str(uuid.uuid4()), "url": "https://cdn.example/y.jpg"}]})
    assert r.status_code == 422, r.text
    assert "không thuộc toilet này" in r.json()["detail"]
    # trùng id trong cùng danh sách
    r = client.patch(f"/api/v1/toilets/{str(t.id)}", json={
        "photos": [{"id": pid, "url": "https://cdn.example/x.jpg"},
                   {"id": pid, "url": "https://cdn.example/z.jpg"}]})
    assert r.status_code == 422, r.text
    # rollback: tên về lại như trước request lỗi, ảnh x vẫn ACTIVE
    assert t.name == "Không đổi"
    db_photos = {str(p.id): p for p in rows(store, ToiletPhoto)}
    assert db_photos[pid].status == "ACTIVE"


def test_update_reviews_photos_none_keeps_empty_clears(store, client):
    t = seed(store)
    tid = str(t.id)
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"user_id": "u1", "rating": 5, "comment": "A",
         "photos": [{"url": "https://cdn.example/rp1.jpg"},
                    {"url": "https://cdn.example/rp2.jpg"}]}]})
    assert r.status_code == 200, r.text
    rv = r.json()["reviews"][0]
    assert len(rv["photos"]) == 2
    rid = rv["id"]
    # không gửi photos -> giữ nguyên
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": rid, "rating": 4, "comment": "A2"}]})
    assert r.status_code == 200, r.text
    rv = r.json()["reviews"][0]
    assert rv["rating"] == 4 and rv["comment"] == "A2"
    assert {p["url"] for p in rv["photos"]} == {
        "https://cdn.example/rp1.jpg", "https://cdn.example/rp2.jpg"}
    # photos: [] -> xoá hết ảnh thảo luận
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": rid, "rating": 4, "comment": "A2", "photos": []}]})
    assert r.status_code == 200, r.text
    assert r.json()["reviews"][0]["photos"] == []
    rv_photos = [p for p in rows(store, ToiletPhoto) if p.review_id is not None]
    assert len(rv_photos) == 2 and all(p.status == "DELETED" for p in rv_photos)


def test_update_remove_review_deletes_it_and_soft_deletes_photos(store, client):
    t = seed(store)
    tid = str(t.id)
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"user_id": "keep", "rating": 3, "comment": "giữ"},
        {"user_id": "drop", "rating": 5, "comment": "xoá",
         "photos": [{"url": "https://cdn.example/drop.jpg"}]},
    ]})
    assert r.status_code == 200, r.text
    assert r.json()["review_count"] == 2 and r.json()["rating"] == 4.0
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"user_id": "keep", "rating": 3, "comment": "giữ"}]})
    assert r.status_code == 200, r.text
    assert [rv["user_id"] for rv in r.json()["reviews"]] == ["keep"]
    assert r.json()["review_count"] == 1 and r.json()["rating"] == 3.0
    db_reviews = rows(store, Review)
    assert len(db_reviews) == 1 and db_reviews[0].user_id == "keep"
    rv_photos = [p for p in rows(store, ToiletPhoto) if p.review_id is not None]
    assert len(rv_photos) == 1 and rv_photos[0].status == "DELETED"


def test_update_clear_all_reviews_resets_rating(store, client):
    t = seed(store, rating=4.0, review_count=2, cleanliness_score=4.0)
    tid = str(t.id)
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"user_id": "u1", "rating": 5}]})
    assert r.status_code == 200, r.text
    assert r.json()["rating"] == 5.0
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": []})
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["reviews"] == [] and b["rating"] is None and b["review_count"] == 0
    assert b["cleanliness_score"] is None
    assert t.rating is None


def test_update_explicit_scores_override_recalc_and_autopromote(store, client):
    t = seed(store)
    tid = str(t.id)
    r = client.patch(f"/api/v1/toilets/{tid}", json={
        "reviews": [{"user_id": "a", "rating": 4}, {"user_id": "b", "rating": 4},
                    {"user_id": "c", "rating": 5}],
        "rating": 4.75, "review_count": 55,
    })
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["verification_status"] == "COMMUNITY_VERIFIED"
    assert b["rating"] == 4.75 and b["review_count"] == 55
    # ép verification_status tường minh thắng auto-promote
    t2 = seed(store)
    r = client.patch(f"/api/v1/toilets/{t2.id}", json={
        "reviews": [{"user_id": "a", "rating": 5}, {"user_id": "b", "rating": 5},
                    {"user_id": "c", "rating": 5}],
        "verification_status": "UNVERIFIED",
    })
    assert r.status_code == 200, r.text
    assert r.json()["verification_status"] == "UNVERIFIED"
    assert r.json()["rating"] == 5.0 and r.json()["review_count"] == 3


def test_update_review_errors(store, client):
    t = seed(store)
    other = seed(store)
    tid = str(t.id)
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"user_id": "u1", "rating": 5}, {"user_id": "u2", "rating": 3}]})
    assert r.status_code == 200, r.text
    by_uid = {x["user_id"]: x for x in r.json()["reviews"]}
    r1 = by_uid["u1"]["id"]
    # review không thuộc toilet này
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": str(uuid.uuid4()), "rating": 5}]})
    assert r.status_code == 422 and "không thuộc toilet này" in r.json()["detail"]
    # review không có id lẫn user
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [{"rating": 5}]})
    assert r.status_code == 422 and "cần id hoặc user_id" in r.json()["detail"]
    # trùng user_id trong danh sách
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": r1, "rating": 5}, {"user_id": "u1", "rating": 4}]})
    assert r.status_code == 422 and "trùng user_id" in r.json()["detail"]
    # trùng id review
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": r1, "rating": 5}, {"id": r1, "rating": 4}]})
    assert r.status_code == 422 and "trùng id review" in r.json()["detail"]
    # đổi user_id của review sang user đang thuộc review khác
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": r1, "user_id": "u2", "rating": 5}]})
    assert r.status_code == 422 and "đã thuộc review khác" in r.json()["detail"]
    # ảnh thảo luận dùng id ảnh địa điểm / id lạ -> 422
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": r1, "rating": 5, "photos": [{"id": str(uuid.uuid4()),
                                            "url": "https://cdn.example/z.jpg"}]}]})
    assert r.status_code == 422 and "không thuộc toilet này" in r.json()["detail"]
    # visited_at tương lai
    r = client.patch(f"/api/v1/toilets/{tid}", json={"reviews": [
        {"id": r1, "rating": 5, "visited_at": "2999-01-01T00:00:00Z"}]})
    assert r.status_code == 422 and "tương lai" in r.json()["detail"]
    # mọi lỗi rollback: dữ liệu cũ nguyên vẹn
    db_reviews = {r_.user_id: r_ for r_ in rows(store, Review) if r_.toilet_id == t.id}
    assert set(db_reviews) == {"u1", "u2"}
    assert db_reviews["u1"].rating == 5 and db_reviews["u2"].rating == 3
    assert db_reviews["u1"].user_id == "u1"
    assert float(t.rating) == 4.0 and t.review_count == 2
    assert other.id in store.toilets


def test_update_review_id_belongs_to_other_toilet_422(store, client):
    t = seed(store)
    other = seed(store)
    rid = uuid.uuid4()
    add_row(store, Review(id=rid, toilet_id=other.id, user_id="u1", rating=5,
                          created_at=datetime.now(timezone.utc)))
    r = client.patch(f"/api/v1/toilets/{t.id}", json={"reviews": [
        {"id": str(rid), "rating": 4}]})
    assert r.status_code == 422, r.text
    assert "không thuộc toilet này" in r.json()["detail"]


# --- DELETE /toilets/{id} ---

def test_delete_cascades_and_returns_counts(store, client):
    r = client.post("/api/v1/toilets", json=FULL_CREATE)
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    tid_uuid = uuid.UUID(tid)
    add_row(store, Report(id=uuid.uuid4(), toilet_id=tid_uuid, user_id="u1", type="CLOSED",
                          created_at=datetime.now(timezone.utc)))
    other = seed(store)
    r = client.delete(f"/api/v1/toilets/{tid}")
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True, "id": tid,
                        "deleted": {"photos": 3, "reviews": 2, "reports": 1}}
    assert tid_uuid not in store.toilets
    assert [p for p in rows(store, ToiletPhoto) if p.toilet_id == tid_uuid] == []
    assert [x for x in rows(store, Review) if x.toilet_id == tid_uuid] == []
    assert [x for x in rows(store, Report) if x.toilet_id == tid_uuid] == []
    assert other.id in store.toilets
    # xoá lần 2 -> 404
    r = client.delete(f"/api/v1/toilets/{tid}")
    assert r.status_code == 404, r.text


def test_delete_does_not_touch_other_toilet_data(store, client):
    a = seed(store)
    b = seed(store)
    add_row(store, ToiletPhoto(id=uuid.uuid4(), toilet_id=a.id, user_id="u",
                               url="https://cdn.example/a.jpg", status="ACTIVE",
                               created_at=datetime.now(timezone.utc)))
    add_row(store, ToiletPhoto(id=uuid.uuid4(), toilet_id=b.id, user_id="u",
                               url="https://cdn.example/b.jpg", status="ACTIVE",
                               created_at=datetime.now(timezone.utc)))
    r = client.delete(f"/api/v1/toilets/{a.id}")
    assert r.status_code == 200, r.text
    assert r.json()["deleted"] == {"photos": 1, "reviews": 0, "reports": 0}
    remaining = rows(store, ToiletPhoto)
    assert len(remaining) == 1 and remaining[0].toilet_id == b.id


def test_delete_also_cleans_gamification_rows(store, client):
    from app.core.security import create_token

    creator = str(uuid.uuid4())
    verifier = str(uuid.uuid4())
    r = client.post("/api/v1/toilets", json={"latitude": 10.7, "longitude": 106.7},
                    headers={"Authorization": f"Bearer {create_token(creator)}"})
    assert r.status_code == 201, r.text
    tid = uuid.UUID(r.json()["id"])
    assert len(rows(store, ContributionEvent)) == 1
    add_row(store, ToiletVerification(toilet_id=tid, user_id=verifier,
                                      created_at=datetime.now(timezone.utc)))
    r = client.delete(f"/api/v1/toilets/{tid}")
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True, "id": str(tid),
                        "deleted": {"photos": 0, "reviews": 0, "reports": 0}}
    assert rows(store, ContributionEvent) == []
    assert rows(store, ToiletVerification) == []


def test_delete_unknown_or_malformed_404(store, client):
    r = client.delete(f"/api/v1/toilets/{uuid.uuid4()}")
    assert r.status_code == 404, r.text
    r = client.delete("/api/v1/toilets/khong-phai-uuid")
    assert r.status_code == 404, r.text
    assert store.toilets == {}
