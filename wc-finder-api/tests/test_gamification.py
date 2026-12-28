"""Community contributor / gamification: points, levels, badges, verify, leaderboard."""
import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select, text

from app.models.favorite import Favorite
from app.models.gamification import ContributionEvent, ToiletVerification
from app.models.photo import ToiletPhoto
from app.models.province import Province
from app.models.report import Report
from app.models.review import Review
from app.models.toilet import Toilet
from app.models.user import User
from app.services.gamification_service import (
    ACTION_TOILET_ADDED,
    ACTION_TOILET_VERIFIED,
    ANONYMOUS_NAME,
    get_gamification_summary,
    get_leaderboard,
    resolve_province,
)


@pytest.fixture(autouse=True)
def _disable_rate_limit():
    from app.core.rate_limit import limiter

    prev = limiter.enabled
    limiter.enabled = False
    try:
        yield
    finally:
        limiter.enabled = prev


class GamificationDB:
    """SQLite thật cho bảng phụ; toilets dùng stub PostGIS trong dict."""

    def __init__(self, session, toilets: dict):
        self.session = session
        self.toilets = toilets

    def get(self, model, ident):
        if model is Toilet:
            try:
                key = uuid.UUID(str(ident))
            except (ValueError, AttributeError):
                return None
            return self.toilets.get(key)
        return self.session.get(model, ident)

    def add(self, obj):
        if isinstance(obj, Toilet):
            self.toilets[obj.id] = obj
        else:
            self.session.add(obj)

    def delete(self, obj):
        if isinstance(obj, Toilet):
            self.toilets.pop(obj.id, None)
        else:
            self.session.delete(obj)

    def execute(self, *a, **k):
        return self.session.execute(*a, **k)

    def flush(self):
        self.session.flush()

    def commit(self):
        self.session.commit()

    def rollback(self):
        self.session.rollback()

    def close(self):
        self.session.close()

    def __getattr__(self, name):
        return getattr(self.session, name)


def make_toilet(**kw):
    defaults = dict(
        id=uuid.uuid4(),
        name="WC Test",
        address="12 Lê Lợi, Quận 1, TP. Hồ Chí Minh",
        verification_status="UNVERIFIED",
        last_verified_at=None,
        status="ACTIVE",
        created_by="seed",
    )
    defaults.update(kw)
    return SimpleNamespace(**defaults)


@pytest.fixture
def gam_env(sqlite_session_factory, db_override, monkeypatch):
    from app.api.routes import gamification as gam_routes
    from app.core import security as security_mod
    from app.services import elastic_service

    TestingSession = sqlite_session_factory([
        Province.__table__, User.__table__, ContributionEvent.__table__,
        ToiletVerification.__table__, Review.__table__,
        ToiletPhoto.__table__, Report.__table__,
    ])
    toilets: dict = {}

    def override_db():
        s = TestingSession()
        try:
            yield GamificationDB(s, toilets)
        finally:
            s.close()

    db_override(override_db)
    monkeypatch.setattr(gam_routes, "invalidate_nearby_cache", lambda: 1)
    monkeypatch.setattr(gam_routes.elastic_service, "reindex_toilet", lambda tid: None)
    monkeypatch.setattr(elastic_service, "enabled", lambda: False)
    monkeypatch.setattr(security_mod, "token_revoked_at", lambda uid: None)
    return SimpleNamespace(Session=TestingSession, toilets=toilets)


def auth_header(uid: str) -> dict:
    from app.core.security import create_token

    return {"Authorization": f"Bearer {create_token(uid)}"}


def add_province(env, code: int, name: str, codename: str,
                 lat: float | None = None, lng: float | None = None):
    s = env.Session()
    try:
        s.add(Province(
            code=code, name=name, codename=codename,
            division_type="province", phone_code=0,
            latitude=lat, longitude=lng,
        ))
        s.commit()
    finally:
        s.close()


def add_user(env, uid: uuid.UUID, name: str | None, email: str):
    s = env.Session()
    try:
        s.add(User(id=uid, email=email, name=name))
        s.commit()
    finally:
        s.close()


def add_event(env, user_id: str, action: str, toilet_id: uuid.UUID | None = None,
              province_code: int | None = 79,
              province_name: str | None = "Thành phố Hồ Chí Minh",
              points: int | None = None) -> ContributionEvent:
    s = env.Session()
    try:
        ev = ContributionEvent(
            user_id=user_id,
            action=action,
            points=points if points is not None else (
                20 if action == ACTION_TOILET_ADDED else 10),
            toilet_id=toilet_id or uuid.uuid4(),
            province_code=province_code,
            province_name=province_name,
        )
        s.add(ev)
        s.commit()
        return ev
    finally:
        s.close()


def count_rows(env, model, *where):
    s = env.Session()
    try:
        q = select(func.count()).select_from(model)
        for condition in where:
            q = q.where(condition)
        return int(s.execute(q).scalar_one() or 0)
    finally:
        s.close()


# --- models / migration constraints ---

def test_gamification_model_constraints():
    from sqlalchemy import UniqueConstraint

    event_constraints = {
        c.name for c in ContributionEvent.__table__.constraints
        if isinstance(c, UniqueConstraint)
    }
    assert "uq_contribution_events_user_action_toilet" in event_constraints
    verify_constraints = {
        c.name for c in ToiletVerification.__table__.constraints
        if isinstance(c, UniqueConstraint)
    }
    assert "uq_toilet_verifications_toilet_user" in verify_constraints


# --- levels / badges / summary ---

def test_empty_summary_explorer_and_active_contributor_badge_exists(gam_env):
    s = gam_env.Session()
    try:
        summary = get_gamification_summary(s, "nobody")
    finally:
        s.close()
    assert summary["points"] == 0
    assert summary["level"]["code"] == "EXPLORER"
    assert summary["level"]["name"] == "Explorer"
    assert summary["next_level"]["code"] == "CONTRIBUTOR"
    assert summary["points_to_next"] == 100
    assert summary["progress"] == 0.0
    badges = {b["code"]: b for b in summary["badges"]}
    assert badges["active_contributor"]["name"] == "Người đóng góp tích cực"
    assert badges["active_contributor"]["earned"] is False
    assert badges["active_contributor"]["target"] == 5
    assert all(b["earned"] is False for b in summary["badges"])


def test_level_thresholds_and_badges(gam_env):
    uid = str(uuid.uuid4())
    for _ in range(5):
        add_event(gam_env, uid, ACTION_TOILET_ADDED)
    s = gam_env.Session()
    try:
        summary = get_gamification_summary(s, uid)
    finally:
        s.close()
    assert summary["points"] == 100
    assert summary["toilets_added"] == 5
    assert summary["contributions"] == 5
    assert summary["level"]["code"] == "CONTRIBUTOR"
    assert summary["next_level"]["code"] == "GUARDIAN"
    assert summary["points_to_next"] == 200
    badges = {b["code"]: b for b in summary["badges"]}
    assert badges["first_contribution"]["earned"] is True
    assert badges["active_contributor"]["earned"] is True
    assert badges["active_contributor"]["name"] == "Người đóng góp tích cực"
    assert badges["trusted_verifier"]["earned"] is False

    uid2 = str(uuid.uuid4())
    for _ in range(14):
        add_event(gam_env, uid2, ACTION_TOILET_ADDED)
    add_event(gam_env, uid2, ACTION_TOILET_VERIFIED)  # 290
    s = gam_env.Session()
    try:
        at_290 = get_gamification_summary(s, uid2)
    finally:
        s.close()
    assert at_290["points"] == 290
    assert at_290["level"]["code"] == "CONTRIBUTOR"
    assert at_290["points_to_next"] == 10
    add_event(gam_env, uid2, ACTION_TOILET_VERIFIED)  # 300
    s = gam_env.Session()
    try:
        at_300 = get_gamification_summary(s, uid2)
    finally:
        s.close()
    assert at_300["level"]["code"] == "GUARDIAN"
    assert at_300["next_level"] is None
    assert at_300["points_to_next"] == 0
    assert at_300["progress"] == 1.0
    badges = {b["code"]: b for b in at_300["badges"]}
    assert badges["guardian"]["earned"] is True
    assert badges["trusted_verifier"]["earned"] is False  # mới 2 verifications

    uid3 = str(uuid.uuid4())
    for _ in range(3):
        add_event(gam_env, uid3, ACTION_TOILET_VERIFIED)
    s = gam_env.Session()
    try:
        verifier_only = get_gamification_summary(s, uid3)
    finally:
        s.close()
    badges = {b["code"]: b for b in verifier_only["badges"]}
    assert verifier_only["points"] == 30
    assert verifier_only["verifications"] == 3
    assert badges["trusted_verifier"]["earned"] is True
    assert badges["active_contributor"]["earned"] is False


# --- province resolution ---

def test_resolve_province_address_alias_priority_and_coords(gam_env):
    add_province(gam_env, 1, "Thành phố Hà Nội", "ha_noi", 21.0278, 105.8342)
    add_province(gam_env, 79, "Thành phố Hồ Chí Minh", "ho_chi_minh", 10.7769, 106.7009)
    add_province(gam_env, 31, "Thành phố Hải Phòng", "hai_phong", 20.8449, 106.6881)
    s = gam_env.Session()
    try:
        assert resolve_province(s, "12 Lê Lợi, Quận 1, tp ho chi minh")[0] == 79
        assert resolve_province(s, "Thành phố Vũng Tàu")[0] == 79
        assert resolve_province(s, "Hải Dương")[0] == 31
        # Địa chỉ có tên đường trùng tên tỉnh khác: chọn tỉnh ở cuối địa chỉ.
        assert resolve_province(s, "123 Đường Hồ Chí Minh, Hà Nội")[0] == 1
        assert resolve_province(s, None, 10.78, 106.70)[0] == 79
        assert resolve_province(s, None, 21.03, 105.83)[0] == 1
        assert resolve_province(s, None, None, None) == (None, None)
    finally:
        s.close()


# --- POST /toilets/{id}/verify ---

def test_verify_auth_not_found_self_and_idempotent(gam_env, client):
    add_province(gam_env, 79, "Thành phố Hồ Chí Minh", "ho_chi_minh")
    t = make_toilet()
    gam_env.toilets[t.id] = t

    r = client.post(f"/api/v1/toilets/{t.id}/verify")
    assert r.status_code == 401

    r = client.post(f"/api/v1/toilets/{uuid.uuid4()}/verify",
                    headers=auth_header(str(uuid.uuid4())))
    assert r.status_code == 404

    owner = str(uuid.uuid4())
    own = make_toilet(created_by=owner)
    gam_env.toilets[own.id] = own
    r = client.post(f"/api/v1/toilets/{own.id}/verify", headers=auth_header(owner))
    assert r.status_code == 409

    uid = str(uuid.uuid4())
    r = client.post(f"/api/v1/toilets/{t.id}/verify", headers=auth_header(uid))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["already_verified"] is False
    assert body["points_awarded"] == 10
    assert body["verifier_count"] == 1
    assert body["verification_status"] == "UNVERIFIED"
    assert body["promoted"] is False
    assert body["last_verified_at"] is not None
    assert body["gamification"]["points"] == 10
    assert body["gamification"]["verifications"] == 1
    assert body["gamification"]["level"]["code"] == "EXPLORER"
    assert body["gamification"]["points_rules"][0]["points"] == 20
    assert count_rows(gam_env, ToiletVerification,
                      ToiletVerification.toilet_id == t.id) == 1
    assert count_rows(gam_env, ContributionEvent,
                      ContributionEvent.toilet_id == t.id) == 1

    r = client.post(f"/api/v1/toilets/{t.id}/verify", headers=auth_header(uid))
    assert r.status_code == 200, r.text
    again = r.json()
    assert again["already_verified"] is True
    assert again["points_awarded"] == 0
    assert again["verifier_count"] == 1
    assert again["gamification"]["points"] == 10
    assert count_rows(gam_env, ContributionEvent,
                      ContributionEvent.toilet_id == t.id) == 1

    s = gam_env.Session()
    try:
        ev = s.execute(
            select(ContributionEvent).where(ContributionEvent.toilet_id == t.id)
        ).scalar_one()
    finally:
        s.close()
    assert ev.action == ACTION_TOILET_VERIFIED
    assert ev.province_code == 79
    assert ev.province_name == "Thành phố Hồ Chí Minh"
    assert ev.points == 10


def test_three_verifiers_promote_to_community_verified(gam_env, client):
    add_province(gam_env, 79, "Thành phố Hồ Chí Minh", "ho_chi_minh")
    t = make_toilet(verification_status="REPORTED", last_verified_at=None)
    gam_env.toilets[t.id] = t

    u1, u2, u3 = (str(uuid.uuid4()) for _ in range(3))
    r1 = client.post(f"/api/v1/toilets/{t.id}/verify", headers=auth_header(u1))
    r2 = client.post(f"/api/v1/toilets/{t.id}/verify", headers=auth_header(u2))
    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json()["verification_status"] == "REPORTED"
    assert r2.json()["verification_status"] == "REPORTED"
    assert r2.json()["verifier_count"] == 2
    assert r2.json()["promoted"] is False

    r3 = client.post(f"/api/v1/toilets/{t.id}/verify", headers=auth_header(u3))
    assert r3.status_code == 200, r3.text
    b3 = r3.json()
    assert b3["verifier_count"] == 3
    assert b3["promoted"] is True
    assert b3["verification_status"] == "COMMUNITY_VERIFIED"
    assert t.verification_status == "COMMUNITY_VERIFIED"
    assert t.last_verified_at is not None
    assert count_rows(gam_env, ToiletVerification,
                      ToiletVerification.toilet_id == t.id) == 3
    assert count_rows(gam_env, ContributionEvent,
                      ContributionEvent.toilet_id == t.id) == 3


def test_verify_keeps_admin_verified_and_hidden_404(gam_env, client):
    add_province(gam_env, 79, "Thành phố Hồ Chí Minh", "ho_chi_minh")
    t = make_toilet(verification_status="ADMIN_VERIFIED")
    gam_env.toilets[t.id] = t
    for _ in range(3):
        r = client.post(f"/api/v1/toilets/{t.id}/verify",
                        headers=auth_header(str(uuid.uuid4())))
        assert r.status_code == 200, r.text
    assert r.json()["verification_status"] == "ADMIN_VERIFIED"
    assert r.json()["promoted"] is False
    assert r.json()["verifier_count"] == 3

    hidden = make_toilet(status="HIDDEN")
    gam_env.toilets[hidden.id] = hidden
    r = client.post(f"/api/v1/toilets/{hidden.id}/verify",
                    headers=auth_header(str(uuid.uuid4())))
    assert r.status_code == 404


# --- leaderboard ---

def _seed_leaderboard(env):
    add_province(env, 1, "Thành phố Hà Nội", "ha_noi")
    add_province(env, 48, "Thành phố Đà Nẵng", "da_nang")
    add_province(env, 79, "Thành phố Hồ Chí Minh", "ho_chi_minh")
    add_province(env, 92, "Thành phố Cần Thơ", "can_tho")
    u1, u2 = uuid.uuid4(), uuid.uuid4()
    anon = str(uuid.uuid4())
    add_user(env, u1, "Nguyễn An", "an@example.com")
    add_user(env, u2, "Trần Bình", "binh@example.com")
    for _ in range(5):  # 100 điểm HCM
        add_event(env, str(u1), ACTION_TOILET_ADDED, province_code=79,
                  province_name="Thành phố Hồ Chí Minh")
    for _ in range(2):  # 40 điểm HCM + 60 điểm Hà Nội
        add_event(env, str(u2), ACTION_TOILET_ADDED, province_code=79,
                  province_name="Thành phố Hồ Chí Minh")
    for _ in range(3):
        add_event(env, str(u2), ACTION_TOILET_ADDED, province_code=1,
                  province_name="Thành phố Hà Nội")
    add_event(env, str(u1), ACTION_TOILET_ADDED, province_code=1,
              province_name="Thành phố Hà Nội")
    add_event(env, anon, ACTION_TOILET_ADDED, province_code=79,
              province_name="Thành phố Hồ Chí Minh")
    return SimpleNamespace(u1=str(u1), u2=str(u2), anon=anon)


def test_leaderboard_default_selected_order_privacy_and_options(gam_env, client):
    _seed_leaderboard(gam_env)
    r = client.get("/api/v1/gamification/leaderboard")
    assert r.status_code == 200, r.text
    assert r.headers.get("cache-control") == "no-store"
    body = r.json()
    assert body["province"] == {"code": 79, "name": "Thành phố Hồ Chí Minh"}
    assert body["total"] == 3
    assert [x["rank"] for x in body["items"]] == [1, 2, 3]
    assert [x["points"] for x in body["items"]] == [100, 40, 20]
    assert [x["display_name"] for x in body["items"]] == [
        "Nguyễn An", "Trần Bình", ANONYMOUS_NAME]
    assert body["items"][0]["level"]["code"] == "CONTRIBUTOR"
    assert body["items"][1]["level"]["code"] == "EXPLORER"
    assert body["items"][0]["toilets_added"] == 5
    assert all(x["is_me"] is False for x in body["items"])
    assert body["my_ranking"] is None
    assert "email" not in body["items"][0]
    assert "an@example.com" not in r.text and "binh@example.com" not in r.text
    assert "user_id" not in body["items"][0]
    options = body["provinces"]
    assert [p["code"] for p in options[:2]] == [79, 1]
    assert options[0]["points"] == 160 and options[1]["points"] == 80
    assert any(p["code"] == 92 and p["points"] == 0 for p in options)
    assert body["points_rules"][0]["points"] == 20
    assert body["points_rules"][1]["points"] == 10


def test_leaderboard_filter_auth_highlight_limit_and_my_ranking(gam_env, client):
    ids = _seed_leaderboard(gam_env)
    r = client.get("/api/v1/gamification/leaderboard?province_code=1",
                   headers=auth_header(ids.u1))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["province"]["code"] == 1
    assert [x["display_name"] for x in body["items"]] == ["Trần Bình", "Nguyễn An"]
    assert [x["points"] for x in body["items"]] == [60, 20]
    assert body["items"][1]["is_me"] is True
    assert body["my_ranking"]["rank"] == 2
    assert body["my_ranking"]["points"] == 20

    # Limit cắt danh sách nhưng vẫn trả vị trí của người đang xem.
    r = client.get("/api/v1/gamification/leaderboard?limit=1",
                   headers=auth_header(ids.u2))
    assert r.status_code == 200, r.text
    top1 = r.json()
    assert len(top1["items"]) == 1
    assert top1["items"][0]["display_name"] == "Nguyễn An"
    assert top1["total"] == 3
    assert top1["my_ranking"]["rank"] == 2
    assert top1["my_ranking"]["points"] == 40
    assert top1["my_ranking"]["display_name"] == "Trần Bình"


def test_leaderboard_national_scope_aggregates_all_provinces(gam_env, client):
    ids = _seed_leaderboard(gam_env)
    # Sự kiện không xác định được tỉnh vẫn tính vào bảng tổng toàn quốc.
    add_event(gam_env, ids.anon, ACTION_TOILET_VERIFIED,
              province_code=None, province_name=None)

    r = client.get("/api/v1/gamification/leaderboard?scope=national",
                   headers=auth_header(ids.u2))
    assert r.status_code == 200, r.text
    assert r.headers.get("cache-control") == "no-store"
    body = r.json()
    assert body["scope"] == "national"
    assert body["province"] is None
    assert body["total"] == 3
    assert body["total_points"] == 250
    assert [x["rank"] for x in body["items"]] == [1, 2, 3]
    assert [x["points"] for x in body["items"]] == [120, 100, 30]
    assert [x["display_name"] for x in body["items"]] == [
        "Nguyễn An", "Trần Bình", ANONYMOUS_NAME]
    assert [x["toilets_added"] for x in body["items"]] == [6, 5, 1]
    assert [x["verifications"] for x in body["items"]] == [0, 0, 1]
    assert body["items"][0]["level"]["code"] == "CONTRIBUTOR"
    assert body["items"][1]["is_me"] is True
    assert body["my_ranking"]["rank"] == 2
    assert body["my_ranking"]["points"] == 100
    assert body["my_ranking"]["toilets_added"] == 5
    assert body["my_ranking"]["display_name"] == "Trần Bình"
    # Tổng tỉnh chỉ cộng sự kiện có tỉnh, không làm sai thống kê tỉnh/thành.
    options = body["provinces"]
    assert [p["code"] for p in options[:2]] == [79, 1]
    assert options[0]["points"] == 160 and options[1]["points"] == 80
    assert any(p["code"] == 92 and p["points"] == 0 for p in options)

    # Limit chỉ cắt items, vẫn trả my_ranking toàn quốc cho người đang xem.
    r = client.get(
        "/api/v1/gamification/leaderboard?scope=national&limit=1",
        headers=auth_header(ids.u2),
    )
    assert r.status_code == 200, r.text
    top1 = r.json()
    assert len(top1["items"]) == 1
    assert top1["items"][0]["display_name"] == "Nguyễn An"
    assert top1["total"] == 3
    assert top1["my_ranking"]["rank"] == 2
    assert top1["my_ranking"]["points"] == 100

    # Mặc định vẫn giữ hành vi cũ: chọn tỉnh dẫn đầu.
    r = client.get("/api/v1/gamification/leaderboard")
    assert r.status_code == 200, r.text
    default_body = r.json()
    assert default_body["scope"] == "province"
    assert default_body["province"]["code"] == 79
    assert default_body["total_points"] == 160

    r = client.get(
        "/api/v1/gamification/leaderboard?scope=national&province_code=79")
    assert r.status_code == 422
    r = client.get("/api/v1/gamification/leaderboard?scope=all")
    assert r.status_code == 422


def test_leaderboard_empty_province_and_unknown_province(gam_env, client):
    _seed_leaderboard(gam_env)
    r = client.get("/api/v1/gamification/leaderboard?province_code=92")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["province"] == {"code": 92, "name": "Thành phố Cần Thơ"}
    assert body["items"] == [] and body["total"] == 0
    assert body["my_ranking"] is None

    r = client.get("/api/v1/gamification/leaderboard?province_code=999")
    assert r.status_code == 404

    r = client.get("/api/v1/gamification/leaderboard?limit=0")
    assert r.status_code == 422


def test_leaderboard_ties_share_rank(gam_env):
    add_province(gam_env, 79, "Thành phố Hồ Chí Minh", "ho_chi_minh")
    a, b, c = (str(uuid.uuid4()) for _ in range(3))
    add_event(gam_env, a, ACTION_TOILET_ADDED, province_code=79)
    add_event(gam_env, b, ACTION_TOILET_ADDED, province_code=79)
    add_event(gam_env, c, ACTION_TOILET_VERIFIED, province_code=79)
    s = gam_env.Session()
    try:
        board = get_leaderboard(s, province_code=79)
    finally:
        s.close()
    assert [(x["rank"], x["points"]) for x in board["items"]] == [
        (1, 20), (1, 20), (3, 10)]


# --- /users/me/stats + DELETE /users/me ---

def test_stats_extends_existing_keys_with_gamification(
        sqlite_session_factory, db_override, auth_override):
    from app.core.database import Base as _Base  # noqa: F401

    TestingSession = sqlite_session_factory([
        Review.__table__, ToiletPhoto.__table__, ContributionEvent.__table__])
    uid = str(uuid.uuid4())
    s = TestingSession()
    try:
        s.execute(text(
            "CREATE TABLE toilets (id CHAR(32), created_by VARCHAR(255))"))
        s.execute(text(
            "INSERT INTO toilets (id, created_by) VALUES (:id, :uid)"),
            {"id": uuid.uuid4().hex, "uid": uid})
        tid = uuid.uuid4()
        s.add(Review(toilet_id=tid, user_id=uid, rating=5))
        s.add(ToiletPhoto(toilet_id=tid, user_id=uid, url="https://cdn/x.jpg"))
        s.add(ContributionEvent(
            user_id=uid, action=ACTION_TOILET_ADDED, points=20,
            toilet_id=uuid.uuid4(), province_code=79,
            province_name="Thành phố Hồ Chí Minh"))
        s.add(ContributionEvent(
            user_id=uid, action=ACTION_TOILET_VERIFIED, points=10,
            toilet_id=uuid.uuid4(), province_code=79,
            province_name="Thành phố Hồ Chí Minh"))
        s.commit()
    finally:
        s.close()
    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    db_override(override_db)
    auth_override(uid)

    from fastapi.testclient import TestClient
    from app.main import app

    r = TestClient(app).get("/api/v1/users/me/stats")
    assert r.status_code == 200, r.text
    assert r.headers.get("cache-control") == "no-store"
    body = r.json()
    assert body["reviews"] == 1
    assert body["photos"] == 1
    assert body["toilets"] == 1
    assert body["contributions"] == 2
    gam = body["gamification"]
    assert gam["points"] == 30
    assert gam["toilets_added"] == 1
    assert gam["verifications"] == 1
    assert gam["contributions"] == 2
    assert gam["level"]["code"] == "EXPLORER"
    assert gam["points_to_next"] == 70
    assert gam["progress"] == 0.3
    assert {b["code"] for b in gam["badges"]} >= {
        "active_contributor", "first_contribution"}


def test_delete_account_removes_gamification_rows(
        sqlite_session_factory, db_override, auth_override, monkeypatch):
    from app.api.routes import users as users_routes
    from app.models.user_session import UserSession

    monkeypatch.setattr(users_routes, "revoke_user_tokens", lambda uid: None)
    monkeypatch.setattr(users_routes, "delete_photo_objects", lambda urls: None)

    TestingSession = sqlite_session_factory([
        User.__table__, Review.__table__, ToiletPhoto.__table__,
        Report.__table__, ContributionEvent.__table__,
        ToiletVerification.__table__, Favorite.__table__,
        UserSession.__table__,
    ])
    uid = uuid.uuid4()
    s = TestingSession()
    try:
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)
        s.add(User(id=uid, email="del@example.com", name="Del"))
        s.add(ContributionEvent(
            user_id=str(uid), action=ACTION_TOILET_ADDED, points=20,
            toilet_id=uuid.uuid4()))
        s.add(ToiletVerification(toilet_id=uuid.uuid4(), user_id=str(uid)))
        s.add(Favorite(user_id=str(uid), toilet_id=uuid.uuid4()))
        s.add(UserSession(
            user_id=uid, created_at=now, last_seen_at=now,
            expires_at=now.replace(year=now.year + 1),
        ))
        s.commit()
    finally:
        s.close()
    def override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    db_override(override_db)
    auth_override(str(uid))

    from fastapi.testclient import TestClient
    from app.main import app

    r = TestClient(app).delete("/api/v1/users/me")
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True}
    s = TestingSession()
    try:
        assert s.execute(select(func.count()).select_from(User)).scalar_one() == 0
        assert s.execute(
            select(func.count()).select_from(ContributionEvent)).scalar_one() == 0
        assert s.execute(
            select(func.count()).select_from(ToiletVerification)).scalar_one() == 0
        assert s.execute(
            select(func.count()).select_from(Favorite)).scalar_one() == 0
        assert s.execute(
            select(func.count()).select_from(UserSession)).scalar_one() == 0
    finally:
        s.close()
