"""Shared fixtures cho API tests: SQLite in-memory, override DB/auth, dọn state."""
import pytest
from fastapi.testclient import TestClient


@pytest.fixture(autouse=True)
def _clear_dependency_overrides():
    from app.main import app
    yield
    app.dependency_overrides.clear()


@pytest.fixture
def client():
    from app.main import app
    return TestClient(app)


@pytest.fixture
def auth_override():
    from app.core.security import get_current_user
    from app.main import app

    def _apply(user_id: str = "test-user"):
        app.dependency_overrides[get_current_user] = lambda: user_id
        return user_id

    return _apply


@pytest.fixture
def registered_user_override():
    """Override dependency yêu cầu tài khoản đã đăng ký (bỏ qua DB lookup)."""
    import uuid as _uuid
    from types import SimpleNamespace
    from app.api.dependencies import get_current_registered_user
    from app.main import app

    def _apply(uid=None, email="user@example.com"):
        user = SimpleNamespace(
            id=uid or _uuid.uuid4(), email=email, name="Test User",
        )
        app.dependency_overrides[get_current_registered_user] = lambda: user
        return user

    return _apply


@pytest.fixture
def db_override():
    from app.core.database import get_db
    from app.main import app

    def _apply(db_or_dep):
        dep = db_or_dep if callable(db_or_dep) else (lambda: db_or_dep)
        app.dependency_overrides[get_db] = dep
        return db_or_dep

    return _apply


@pytest.fixture
def sqlite_session_factory():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    from app.core.database import Base

    def _build(tables):
        # sqlite:// in-memory: mỗi connection 1 DB riêng -> StaticPool để
        # TestClient (thread khác) và test dùng chung một DB.
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(engine, tables=tables)
        return sessionmaker(bind=engine, autoflush=False)

    return _build
