import io
import uuid

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.core import config
from app.core.security import create_token
import app.api.routes.uploads as uploads

client = TestClient(app)
GOOD_ID = str(uuid.uuid4())
USER_ID = uuid.uuid4()


def _make_jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (16, 16), (10, 120, 200)).save(buf, format="JPEG")
    return buf.getvalue()


JPEG = _make_jpeg()


class FakeToilet:
    pass


class FakeUser:
    id = USER_ID


class FakeDB:
    def __init__(self):
        self.added = []

    def get(self, model, tid):
        from app.models.user import User
        if model is User:
            return FakeUser() if str(tid) == str(USER_ID) else None
        return FakeToilet() if str(tid) == GOOD_ID else None

    def add(self, obj):
        self.added.append(obj)

    def commit(self):
        pass


class FakeS3:
    def __init__(self):
        self.puts = []

    def put_object(self, **kwargs):
        self.puts.append(kwargs)
        return {}


def _setup(monkeypatch, db_override):
    fake_db = FakeDB()
    fake_s3 = FakeS3()
    db_override(fake_db)
    monkeypatch.setattr(uploads, "_s3", lambda: fake_s3)
    st = config.Settings()
    st.S3_ENDPOINT = "http://minio:9000"
    st.S3_PUBLIC_URL = "http://localhost:9000"
    st.S3_BUCKET = "wc-finder"
    monkeypatch.setattr(uploads, "get_settings", lambda: st)
    return fake_db, fake_s3, st


def _auth():
    return {"Authorization": f"Bearer {create_token(str(USER_ID))}"}


def test_requires_auth():
    r = client.post(f"/api/v1/toilets/{GOOD_ID}/photos/upload",
                    files={"file": ("a.jpg", JPEG, "image/jpeg")})
    assert r.status_code in (401, 403)


def test_bad_uuid_404(monkeypatch, db_override):
    _setup(monkeypatch, db_override)
    r = client.post("/api/v1/toilets/not-a-uuid/photos/upload",
                    files={"file": ("a.jpg", JPEG, "image/jpeg")},
                    headers=_auth())
    assert r.status_code == 404


def test_501_without_storage(monkeypatch, db_override):
    _, _, st = _setup(monkeypatch, db_override)
    st.S3_ENDPOINT = None
    r = client.post(f"/api/v1/toilets/{GOOD_ID}/photos/upload",
                    files={"file": ("a.jpg", JPEG, "image/jpeg")},
                    headers=_auth())
    assert r.status_code == 501


def test_400_unsupported_type(monkeypatch, db_override):
    _setup(monkeypatch, db_override)
    r = client.post(f"/api/v1/toilets/{GOOD_ID}/photos/upload",
                    files={"file": ("a.heic", b"data", "image/heic")},
                    headers=_auth())
    assert r.status_code == 400


def test_413_oversize(monkeypatch, db_override):
    _setup(monkeypatch, db_override)
    big = b"\xff\xd8\xff\xe0" + b"\x00" * (5 * 1024 * 1024)
    r = client.post(f"/api/v1/toilets/{GOOD_ID}/photos/upload",
                    files={"file": ("big.jpg", big, "image/jpeg")},
                    headers=_auth())
    assert r.status_code == 413


def test_400_fake_image(monkeypatch, db_override):
    _setup(monkeypatch, db_override)
    r = client.post(f"/api/v1/toilets/{GOOD_ID}/photos/upload",
                    files={"file": ("a.jpg", b"not an image", "image/jpeg")},
                    headers=_auth())
    assert r.status_code == 400


def test_201_success(monkeypatch, db_override):
    fake_db, fake_s3, _ = _setup(monkeypatch, db_override)
    r = client.post(f"/api/v1/toilets/{GOOD_ID}/photos/upload",
                    files={"file": ("a.jpg", JPEG, "image/jpeg")},
                    headers={**_auth(), "Host": "172.31.4.163:8000"})
    assert r.status_code == 201, r.text
    body = r.json()
    # DB chỉ lưu key; url trả về là endpoint view qua BE.
    assert body["key"].startswith("toilets/")
    assert body["key"].endswith(".jpg")
    assert body["url"].startswith(
        "http://172.31.4.163:8000/api/v1/photos/view?key=toilets%2F")
    assert body["url"].endswith(".jpg")
    assert len(fake_s3.puts) == 1
    assert fake_s3.puts[0]["ContentType"] == "image/jpeg"
    assert len(fake_db.added) == 1
    assert fake_db.added[0].url == body["key"]
