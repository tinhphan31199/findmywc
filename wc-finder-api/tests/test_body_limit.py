"""Body limit middleware: vượt 1MB (JSON) / 6MB (upload) phải trả 413 kể cả chunked."""
import asyncio
import json

from app.main import app


def _run_asgi(path, chunks, headers=None):
    msgs = []
    for i, chunk in enumerate(chunks):
        msgs.append({
            "type": "http.request", "body": chunk,
            "more_body": i < len(chunks) - 1,
        })
    idx = {"i": 0}

    async def receive():
        if idx["i"] < len(msgs):
            m = msgs[idx["i"]]
            idx["i"] += 1
            return m
        return {"type": "http.disconnect"}

    sent = []

    async def send(message):
        sent.append(message)

    extra = {k.lower().encode(): v.encode() for k, v in (headers or {}).items()}
    hdrs = [(b"host", b"testserver")]
    if b"content-type" not in extra:
        hdrs.append((b"content-type", b"application/json"))
    hdrs.extend(extra.items())
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": b"",
        "headers": hdrs,
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
        "state": {},
    }

    async def run():
        await app(scope, receive, send)

    asyncio.run(run())
    status = next(m["status"] for m in sent if m["type"] == "http.response.start")
    body = b"".join(m.get("body", b"") for m in sent if m["type"] == "http.response.body")
    return status, body


def test_chunked_body_over_1mb_returns_413():
    half = b" " * (600 * 1024)
    chunks = [
        b'{"email":"a@b.co","password":"x",' + half,
        half + b" " * 100 + b"}",
    ]
    # Không khai báo Content-Length (chunked).
    status, body = _run_asgi("/api/v1/auth/login", chunks,
                             headers={"transfer-encoding": "chunked"})
    assert status == 413, body[:300]
    assert json.loads(body)["detail"] == "request body too large"


def test_declared_content_length_over_limit_returns_413():
    status, body = _run_asgi(
        "/api/v1/auth/login",
        [b'{"email":"a@b.co","password":"x"}'],
        headers={"content-length": str(2 * 1024 * 1024)},
    )
    assert status == 413, body[:300]
    assert json.loads(body)["detail"] == "request body too large"


def test_chunked_upload_over_6mb_returns_413(registered_user_override):
    # Cần auth hợp lệ để route đọc multipart body (nếu không sẽ 401 trước).
    registered_user_override()
    head = (
        b"--xyz\r\n"
        b'Content-Disposition: form-data; name="file"; filename="a.jpg"\r\n'
        b"Content-Type: image/jpeg\r\n\r\n"
    )
    chunk = b"a" * (1024 * 1024)
    chunks = [head] + [chunk] * 7 + [b"\r\n--xyz--\r\n"]
    status, body = _run_asgi(
        "/api/v1/toilets/00000000-0000-0000-0000-000000000000/photos/upload",
        chunks,
        headers={"transfer-encoding": "chunked",
                 "content-type": "multipart/form-data; boundary=xyz"},
    )
    assert status == 413, body[:300]
    assert json.loads(body)["detail"] == "request body too large"
