from app.schemas.toilet import ToiletCreate

def test_create_validates_coords():
    t = ToiletCreate(name="WC", latitude=10.7769, longitude=106.7009)
    assert t.latitude == 10.7769
