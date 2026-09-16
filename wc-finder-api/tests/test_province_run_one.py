# RED: run_one must upsert parent province before wards (FK constraint)
from contextlib import nullcontext


class _FakeDB:
    def __init__(self):
        self.executed = []

    def execute(self, stmt):
        self.executed.append(str(stmt))

    def begin_nested(self):
        return nullcontext()

    def commit(self):
        pass

    def rollback(self):
        pass

    def close(self):
        pass


def test_run_one_upserts_parent_province_first(monkeypatch):
    import app.workers.province_sync as ps

    fake = _FakeDB()
    monkeypatch.setattr("app.core.database.SessionLocal", lambda: fake)
    monkeypatch.setattr(
        ps, "fetch_province_detail",
        lambda code: {"name": "Thành phố Hồ Chí Minh", "code": 79,
                      "codename": "ho_chi_minh", "division_type": "t",
                      "phone_code": 28,
                      "wards": [{"name": "P Tân Định", "code": 26737,
                                 "codename": "p", "division_type": "phường",
                                 "province_code": 79}]},
    )
    stats = ps.run_one(79)
    assert stats["wards"] == 1
    assert any("provinces" in s for s in fake.executed), "parent province never upserted"
    first_province = next(i for i, s in enumerate(fake.executed) if "provinces" in s)
    first_ward = next(i for i, s in enumerate(fake.executed) if "wards" in s)
    assert first_province < first_ward, "province must be upserted before wards (FK)"
