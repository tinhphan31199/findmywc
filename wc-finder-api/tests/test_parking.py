import uuid
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.parking import Parking

PARKING_PARAMS = {
    "lat": 10.7769,
    "lng": 106.7009,
    "mode": "motorbike",
    "radius_m": 500,
}


@pytest.fixture
def parking_db(sqlite_session_factory, db_override):
    TestingSession = sqlite_session_factory([Parking.__table__])

    def override_db():
        session = TestingSession()
        try:
            yield session
        finally:
            session.close()

    db_override(override_db)
    return TestingSession


def _add_parking(
    session,
    *,
    parking_id=None,
    name="Bãi đỗ",
    address=None,
    latitude=10.7769,
    longitude=106.7009,
    kind="mixed",
    fee=None,
    covered=None,
    capacity=None,
    status="ACTIVE",
):
    now = datetime.now(timezone.utc)
    parking = Parking(
        id=parking_id or uuid.uuid4(),
        name=name,
        address=address,
        latitude=latitude,
        longitude=longitude,
        kind=kind,
        fee=fee,
        covered=covered,
        capacity=capacity,
        source="COMMUNITY",
        status=status,
        created_by="test",
        created_at=now,
        updated_at=now,
    )
    session.add(parking)
    return parking


def test_parking_endpoint_queries_active_db_rows_by_mode_and_distance(
    auth_override, parking_db
):
    auth_override("u-parking-1")
    nearer_id = uuid.uuid4()
    car_id = uuid.uuid4()
    bike_id = uuid.uuid4()
    hidden_id = uuid.uuid4()
    far_id = uuid.uuid4()
    session = parking_db()
    try:
        _add_parking(
            session,
            parking_id=nearer_id,
            name="Bãi gần",
            address="12 Lê Lợi",
            latitude=10.7770,
            longitude=106.7009,
            kind="mixed",
            fee=True,
            covered=False,
            capacity=80,
        )
        _add_parking(
            session,
            parking_id=car_id,
            name="Bãi ô tô",
            latitude=10.7795,
            longitude=106.7009,
            kind="car",
        )
        _add_parking(
            session,
            parking_id=bike_id,
            name="Bãi xe máy",
            latitude=10.7765,
            longitude=106.7009,
            kind="motorbike",
        )
        _add_parking(
            session,
            parking_id=hidden_id,
            name="Bãi ẩn",
            latitude=10.77695,
            longitude=106.7009,
            kind="car",
            status="HIDDEN",
        )
        _add_parking(
            session,
            parking_id=far_id,
            name="Bãi xa",
            latitude=10.80,
            longitude=106.7009,
            kind="car",
        )
        session.commit()
    finally:
        session.close()

    client = TestClient(app)
    response = client.get(
        "/api/v1/route/parking",
        params={**PARKING_PARAMS, "mode": "car"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "car"
    assert body["radiusMeters"] == 500
    assert body["source"] == "Flushy"
    assert [item["id"] for item in body["items"]] == [str(nearer_id), str(car_id)]
    first = body["items"][0]
    assert first == {
        "id": str(nearer_id),
        "name": "Bãi gần",
        "address": "12 Lê Lợi",
        "latitude": 10.7770,
        "longitude": 106.7009,
        "distanceMeters": first["distanceMeters"],
        "kind": "mixed",
        "fee": True,
        "covered": False,
        "capacity": 80,
    }
    assert isinstance(first["distanceMeters"], int)
    assert 5 <= first["distanceMeters"] <= 20
    assert 260 <= body["items"][1]["distanceMeters"] <= 320

    response = client.get(
        "/api/v1/route/parking",
        params={**PARKING_PARAMS, "mode": "motorbike"},
    )
    assert response.status_code == 200, response.text
    motorbike_body = response.json()
    assert motorbike_body["mode"] == "motorbike"
    assert [item["id"] for item in motorbike_body["items"]] == [
        str(nearer_id),
        str(bike_id),
    ]

    response = client.get(
        "/api/v1/route/parking",
        params={**PARKING_PARAMS, "mode": "car", "radius_m": 200},
    )
    assert response.status_code == 200, response.text
    assert [item["id"] for item in response.json()["items"]] == [str(nearer_id)]


def test_parking_endpoint_returns_five_nearest_active_parkings(
    auth_override, parking_db
):
    auth_override("u-parking-2")
    inserted = []
    session = parking_db()
    try:
        for index in range(7):
            parking_id = uuid.uuid4()
            inserted.append((uuid.uuid4(), parking_id))
            _add_parking(
                session,
                parking_id=parking_id,
                name=f"Bãi {index}",
                latitude=10.7769 + 0.0002 * (index + 1),
                longitude=106.7009,
                kind="car",
            )
        session.commit()
    finally:
        session.close()
    expected = [str(parking_id) for _, parking_id in inserted[:5]]

    response = TestClient(app).get(
        "/api/v1/route/parking",
        params={**PARKING_PARAMS, "mode": "car"},
    )
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert len(items) == 5
    assert [item["id"] for item in items] == expected
    distances = [item["distanceMeters"] for item in items]
    assert distances == sorted(distances)


def test_parking_endpoint_returns_empty_list_when_db_has_no_parkings(
    auth_override, parking_db
):
    auth_override("u-parking-3")
    response = TestClient(app).get("/api/v1/route/parking", params=PARKING_PARAMS)
    assert response.status_code == 200, response.text
    assert response.json() == {
        "items": [],
        "mode": "motorbike",
        "radiusMeters": 500,
        "source": "Flushy",
    }


def test_parking_endpoint_requires_auth_and_valid_params(auth_override, parking_db):
    client = TestClient(app)
    assert client.get("/api/v1/route/parking", params=PARKING_PARAMS).status_code == 401
    auth_override("u-parking-4")
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "mode": "foot"}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "mode": "bicycle"}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "radius_m": 100}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "lat": 91}
    ).status_code == 422
    assert client.get(
        "/api/v1/route/parking", params={**PARKING_PARAMS, "radius_m": 1501}
    ).status_code == 422
