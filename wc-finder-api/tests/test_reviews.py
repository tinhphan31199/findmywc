from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_review_requires_auth():
    r = client.post("/api/v1/toilets/00000000-0000-0000-0000-000000000000/reviews",
                    json={"rating": 5})
    assert r.status_code in (401, 403)

def test_review_rejects_bad_rating():
    from app.schemas.review import ReviewCreate
    import pytest
    from pydantic import ValidationError
    with pytest.raises(ValidationError):
        ReviewCreate(rating=6)
