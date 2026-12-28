"""Upload cần tài khoản đã đăng ký; /photos/view chỉ phục vụ ảnh ACTIVE trong DB."""
import io
import uuid

from fastapi.testclient import TestClient

from app.main import app
from app.core import config
from app.core.security import create_access_token

client = TestClient(app)


class FakeDB:
    def get(self, model, ident):
        return None


def test_upload_photo_requires_registered_account(db_override):
    db_override(FakeDB())
    anon = create_access_token(str(uuid.uuid5(uuid.NAMESPACE_DNS, "device-abcdefgh")))
    url = f"/api/v1/toilets/{uuid.uuid4()}/photos/upload"
    files = {"file": ("a.jpg", b"\xff\xd8\xff\xe0abc", "image/jpeg")}
    r = client.post(url, files=files)
    assert r.status_code == 401
    r2 = client.post(url, files=files,
                     headers={"Authorization": f"Bearer {anon}"})
    assert r2.status_code == 403


class FakeS3:
    def __init__(self, objects):
        self.objects = objects
        self.puts = []

    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise Exception("NoSuchKey")
        content_type = "image/webp" if Key.endswith(".webp") else "image/jpeg"
        return {"Body": io.BytesIO(self.objects[Key]), "ContentType": content_type}

    def put_object(self, **kwargs):
        self.puts.append(kwargs)
        return {}


def _setup_view_env(sqlite_session_factory, db_override, monkeypatch):
    import app.api.routes.uploads as uploads
    from app.models.photo import ToiletPhoto

    TestingSession = sqlite_session_factory([ToiletPhoto.__table__])
    toilet_id = uuid.uuid4()
    active_key = f"toilets/{uuid.uuid4()}.jpg"
    hidden_key = f"toilets/{uuid.uuid4()}.jpg"
    deleted_key = f"toilets/{uuid.uuid4()}.jpg"
    unknown_key = f"toilets/{uuid.uuid4()}.jpg"
    db = TestingSession()
    db.add_all([
        ToiletPhoto(toilet_id=toilet_id, user_id="u1", url=active_key, status="ACTIVE"),
        ToiletPhoto(toilet_id=toilet_id, user_id="u1", url=hidden_key, status="HIDDEN"),
        ToiletPhoto(toilet_id=toilet_id, user_id="u1", url=deleted_key, status="DELETED"),
    ])
    db.commit()
    db.close()

    def override_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()

    db_override(override_db)
    fake_s3 = FakeS3({
        active_key: b"ACTIVE-IMAGE-BYTES",
        hidden_key: b"HIDDEN-IMAGE-BYTES",
        deleted_key: b"DELETED-IMAGE-BYTES",
        unknown_key: b"UNKNOWN-IMAGE-BYTES",
        "affiliate/art/AFFILIATE_HERO.webp": b"RIFF-AFFILIATE-HERO-WEBP",
    })
    monkeypatch.setattr(uploads, "_s3", lambda: fake_s3)
    st = config.Settings(_env_file=None)
    st.S3_ENDPOINT = "http://minio:9000"
    st.S3_BUCKET = "wc-finder"
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    return {
        "active": active_key, "hidden": hidden_key,
        "deleted": deleted_key, "unknown": unknown_key,
        "art": "affiliate/art/AFFILIATE_HERO.webp",
    }


def test_photos_view_serves_active_photo_without_auth(
    sqlite_session_factory, db_override, monkeypatch
):
    keys = _setup_view_env(sqlite_session_factory, db_override, monkeypatch)
    r = client.get("/api/v1/photos/view", params={"key": keys["active"]})
    assert r.status_code == 200, r.text
    assert r.content == b"ACTIVE-IMAGE-BYTES"
    assert r.headers["content-type"].startswith("image/jpeg")


def test_photos_view_404_for_hidden_deleted_or_missing(
    sqlite_session_factory, db_override, monkeypatch
):
    keys = _setup_view_env(sqlite_session_factory, db_override, monkeypatch)
    for name in ("hidden", "deleted", "unknown"):
        r = client.get("/api/v1/photos/view", params={"key": keys[name]})
        assert r.status_code == 404, f"{name}: {r.status_code} {r.text}"


def test_photos_view_invalid_key_400(
    sqlite_session_factory, db_override, monkeypatch
):
    _setup_view_env(sqlite_session_factory, db_override, monkeypatch)
    r = client.get("/api/v1/photos/view", params={"key": "evil/x.jpg"})
    assert r.status_code == 400


def test_photos_view_serves_allowlisted_affiliate_art_without_db_row(
    sqlite_session_factory, db_override, monkeypatch
):
    keys = _setup_view_env(sqlite_session_factory, db_override, monkeypatch)
    r = client.get("/api/v1/photos/view", params={"key": keys["art"]})
    assert r.status_code == 200, r.text
    assert r.content == b"RIFF-AFFILIATE-HERO-WEBP"
    assert r.headers["content-type"].startswith("image/webp")
    # Ảnh minh hoạ luôn trả bản gốc, không tạo thumb riêng.
    r_thumb = client.get(
        "/api/v1/photos/view", params={"key": keys["art"], "size": "thumb"}
    )
    assert r_thumb.status_code == 200, r_thumb.text
    assert r_thumb.content == b"RIFF-AFFILIATE-HERO-WEBP"
    assert r_thumb.headers["content-type"].startswith("image/webp")


def test_photos_view_rejects_unlisted_affiliate_art_key(
    sqlite_session_factory, db_override, monkeypatch
):
    _setup_view_env(sqlite_session_factory, db_override, monkeypatch)
    for key in (
        "affiliate/art/AFFILIATE_UNKNOWN.webp",
        "affiliate/art/AFFILIATE_HERO.png",
        "affiliate/other/AFFILIATE_HERO.webp",
        "affiliate/art/../toilets/evil.jpg",
    ):
        r = client.get("/api/v1/photos/view", params={"key": key})
        assert r.status_code == 400, f"{key}: {r.status_code} {r.text}"
