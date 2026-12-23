"""Production bắt buộc khai báo TRUSTED_PROXY_IPS tường minh hoặc opt-out."""
import pytest
from starlette.requests import Request


def _prod_settings(**overrides):
    from app.core import config

    st = config.Settings(_env_file=None)
    st.ENVIRONMENT = "production"
    st.JWT_SECRET = "prod-jwt-secret-not-default"
    st.S3_SECRET_KEY = "prod-s3-secret-not-default"
    st.CORS_ORIGINS = ""
    for key, value in overrides.items():
        setattr(st, key, value)
    return st


def test_prod_rejects_default_trusted_proxy_ips():
    from app.core import config

    st = _prod_settings()
    with pytest.raises(RuntimeError) as exc:
        config.validate_production_settings(st)
    msg = str(exc.value)
    assert "TRUSTED_PROXY_IPS" in msg
    assert "'none'" in msg


def test_prod_rejects_empty_trusted_proxy_ips():
    from app.core import config

    with pytest.raises(RuntimeError, match="TRUSTED_PROXY_IPS"):
        config.validate_production_settings(_prod_settings(TRUSTED_PROXY_IPS=""))


def test_prod_accepts_explicit_trusted_proxy_list():
    from app.core import config

    config.validate_production_settings(
        _prod_settings(TRUSTED_PROXY_IPS="127.0.0.1/32,10.20.0.0/16")
    )
    config.validate_production_settings(
        _prod_settings(TRUSTED_PROXY_IPS="172.18.0.2")
    )


def test_prod_accepts_explicit_opt_out_none():
    from app.core import config

    config.validate_production_settings(_prod_settings(TRUSTED_PROXY_IPS="none"))
    config.validate_production_settings(_prod_settings(TRUSTED_PROXY_IPS="NONE"))


def test_prod_rejects_invalid_cidr():
    from app.core import config

    with pytest.raises(RuntimeError, match="không hợp lệ"):
        config.validate_production_settings(
            _prod_settings(TRUSTED_PROXY_IPS="127.0.0.1/32,not-an-ip")
        )


def test_dev_keeps_default_behavior():
    from app.core import config

    st = config.Settings(_env_file=None)
    st.ENVIRONMENT = "development"
    # Không raise dù dùng mặc định.
    config.validate_production_settings(st)


def _req(peer, headers=None):
    hdrs = [(b"host", b"api.example.com")]
    for k, v in (headers or {}).items():
        hdrs.append((k.lower().encode(), v.encode()))
    return Request({
        "type": "http", "method": "GET", "path": "/", "scheme": "http",
        "headers": hdrs, "query_string": b"",
        "client": (peer, 12345) if peer else None,
    })


def test_opt_out_none_disables_proxy_header_trust(monkeypatch):
    import app.core.rate_limit as rl
    from app.core import config

    st = config.Settings(_env_file=None)
    st.TRUSTED_PROXY_IPS = "none"
    monkeypatch.setattr(rl, "get_settings", lambda: st)
    assert rl._trusted_networks() == ()
    # Peer loopback nhưng opt-out -> bỏ qua CF-Connecting-IP giả mạo.
    r = _req("127.0.0.1", {"CF-Connecting-IP": "8.8.8.8",
                           "X-Forwarded-For": "9.9.9.9"})
    assert rl._client_key(r) == "127.0.0.1"


def test_explicit_trusted_proxy_list_still_trusts_matching_peer(monkeypatch):
    import app.core.rate_limit as rl
    from app.core import config

    st = config.Settings(_env_file=None)
    st.TRUSTED_PROXY_IPS = "10.20.0.0/16"
    monkeypatch.setattr(rl, "get_settings", lambda: st)
    r = _req("10.20.1.5", {"CF-Connecting-IP": "8.8.8.8"})
    assert rl._client_key(r) == "8.8.8.8"
    # Loopback không còn nằm trong danh sách -> không tin header.
    r2 = _req("127.0.0.1", {"CF-Connecting-IP": "8.8.8.8"})
    assert rl._client_key(r2) == "127.0.0.1"
