"""Một review / (toilet, user): route trả 409 + migration 0016 + model constraint."""
import pathlib
import uuid

from sqlalchemy.exc import IntegrityError
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


class ToiletStub:
    def __init__(self, tid):
        self.id = tid
        self.rating = None
        self.review_count = 0
        self.cleanliness_score = None
        self.verification_status = "UNVERIFIED"
        self.last_verified_at = None


class ToiletAwareDB:
    """Session SQLite thật cho bảng reviews; Toilet trả stub (PostGIS)."""

    def __init__(self, session, toilet):
        self.session = session
        self.toilet = toilet

    def get(self, model, ident):
        from app.models.toilet import Toilet
        if model is Toilet:
            return self.toilet if str(ident) == str(self.toilet.id) else None
        return self.session.get(model, ident)

    def execute(self, *a, **k):
        return self.session.execute(*a, **k)

    def __getattr__(self, name):
        return getattr(self.session, name)


def _setup_review_env(sqlite_session_factory, db_override, toilet):
    from app.models.review import Review

    TestingSession = sqlite_session_factory([Review.__table__])
    holder = {}

    def override_db():
        s = TestingSession()
        try:
            yield ToiletAwareDB(s, toilet)
        finally:
            s.close()

    db_override(override_db)
    holder["factory"] = TestingSession
    return holder


def test_second_review_by_same_user_409(
    sqlite_session_factory, db_override, auth_override
):
    from app.api.routes.reviews import DUPLICATE_REVIEW_DETAIL

    toilet = ToiletStub(uuid.uuid4())
    holder = _setup_review_env(sqlite_session_factory, db_override, toilet)
    uid = str(uuid.uuid4())
    auth_override(uid)
    url = f"/api/v1/toilets/{toilet.id}/reviews"
    r1 = client.post(url, json={"rating": 5, "cleanliness": 4, "comment": "Sạch"})
    assert r1.status_code == 201, r1.text
    r2 = client.post(url, json={"rating": 1, "cleanliness": 1, "comment": "Spam"})
    assert r2.status_code == 409, r2.text
    assert r2.json()["detail"] == DUPLICATE_REVIEW_DETAIL
    # Chỉ có đúng 1 hàng trong DB và rating không bị ghi đè bởi review thứ 2.
    from sqlalchemy import func, select
    from app.models.review import Review

    db = holder["factory"]()
    count = db.execute(select(func.count()).select_from(Review)).scalar_one()
    db.close()
    assert count == 1


def test_different_users_can_each_review_once(
    sqlite_session_factory, db_override, auth_override
):
    toilet = ToiletStub(uuid.uuid4())
    _setup_review_env(sqlite_session_factory, db_override, toilet)
    url = f"/api/v1/toilets/{toilet.id}/reviews"
    auth_override(str(uuid.uuid4()))
    r1 = client.post(url, json={"rating": 5})
    assert r1.status_code == 201, r1.text
    auth_override(str(uuid.uuid4()))
    r2 = client.post(url, json={"rating": 4})
    assert r2.status_code == 201, r2.text
    # User thứ 2 đánh giá lần 2 trên cùng toilet -> 409.
    r3 = client.post(url, json={"rating": 2})
    assert r3.status_code == 409, r3.text


def test_review_race_integrity_error_maps_to_409(
    sqlite_session_factory, db_override, auth_override
):
    from app.api.routes.reviews import DUPLICATE_REVIEW_DETAIL

    toilet = ToiletStub(uuid.uuid4())
    holder = {}

    from app.models.review import Review
    TestingSession = sqlite_session_factory([Review.__table__])

    class RaceDB(ToiletAwareDB):
        def __init__(self, session, toilet):
            super().__init__(session, toilet)
            self.rolled_back = False

        def flush(self):
            raise IntegrityError("INSERT INTO reviews", {}, Exception("unique"))

        def rollback(self):
            self.rolled_back = True
            return self.session.rollback()

    race_holder = {}

    def override_db():
        s = TestingSession()
        try:
            wrapper = RaceDB(s, toilet)
            race_holder["db"] = wrapper
            yield wrapper
        finally:
            s.close()

    db_override(override_db)
    auth_override(str(uuid.uuid4()))
    r = client.post(f"/api/v1/toilets/{toilet.id}/reviews", json={"rating": 5})
    assert r.status_code == 409, r.text
    assert r.json()["detail"] == DUPLICATE_REVIEW_DETAIL
    assert race_holder["db"].rolled_back is True
    holder["factory"] = TestingSession


def test_model_declares_unique_constraint():
    from sqlalchemy import UniqueConstraint
    from app.models.review import Review

    constraints = [
        c for c in Review.__table__.constraints if isinstance(c, UniqueConstraint)
    ]
    cols = {tuple(sorted(col.name for col in c.columns)) for c in constraints}
    assert ("toilet_id", "user_id") in cols
    assert any(c.name == "uq_reviews_toilet_user" for c in constraints)


def test_migration_0017_head_and_0016_constraint():
    from alembic.script import ScriptDirectory
    from alembic.config import Config

    root = pathlib.Path(__file__).resolve().parents[1]
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "migrations"))
    script = ScriptDirectory.from_config(cfg)
    heads = script.get_heads()
    assert heads == ["0025"]
    rev = script.get_revision("0016")
    assert rev.down_revision == "0015"
    src = pathlib.Path(rev.path).read_text()
    assert "uq_reviews_toilet_user" in src
    assert "create_unique_constraint" in src
    assert "DELETE FROM reviews" in src
    head = script.get_revision("0017")
    assert head.down_revision == "0016"
    head_src = pathlib.Path(head.path).read_text()
    assert "contribution_events" in head_src
    assert "toilet_verifications" in head_src
    favorites = script.get_revision("0018")
    assert favorites.down_revision == "0017"
    favorites_src = pathlib.Path(favorites.path).read_text()
    assert "favorites" in favorites_src
    assert "idx_favorites_user_created" in favorites_src
    context = script.get_revision("0019")
    assert context.down_revision == "0018"
    context_src = pathlib.Path(context.path).read_text()
    assert "ward" in context_src
    assert "landmarks" in context_src
    sessions = script.get_revision("0020")
    assert sessions.down_revision == "0019"
    sessions_src = pathlib.Path(sessions.path).read_text()
    assert "user_sessions" in sessions_src
    assert "revoked_at" in sessions_src
    presence = script.get_revision("0021")
    assert presence.down_revision == "0020"
    presence_src = pathlib.Path(presence.path).read_text()
    assert "in_app" in presence_src
    assert "user_sessions" in presence_src
    parkings = script.get_revision("0022")
    assert parkings.down_revision == "0021"
    parkings_src = pathlib.Path(parkings.path).read_text()
    assert "parkings" in parkings_src
    assert "idx_parkings_location" in parkings_src
    affiliate = script.get_revision("0023")
    assert affiliate.down_revision == "0022"
    more_products = script.get_revision("0024")
    assert more_products.down_revision == "0023"
    more_src = pathlib.Path(more_products.path).read_text()
    assert "ON CONFLICT DO NOTHING" in more_src
    assert "b0000000-0000-4000-8000-000000000026" in more_src
    parking_flag = script.get_revision("0025")
    assert parking_flag.down_revision == "0024"
    parking_flag_src = pathlib.Path(parking_flag.path).read_text()
    assert "has_parking" in parking_flag_src
    assert "add_column" in parking_flag_src
    assert "drop_column" in parking_flag_src
