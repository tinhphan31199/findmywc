from fastapi.testclient import TestClient
from app.main import app
client = TestClient(app)

def test_report_requires_auth():
    r = client.post("/api/v1/toilets/00000000-0000-0000-0000-000000000000/reports",
                    json={"type": "CLOSED"})
    assert r.status_code in (401, 403)

def test_report_rejects_bad_type():
    from app.schemas.report import ReportCreate
    import pytest
    from pydantic import ValidationError
    with pytest.raises(ValidationError):
        ReportCreate(type="BOGUS")
