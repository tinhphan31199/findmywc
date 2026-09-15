import argparse, httpx

OVERPASS = "https://overpass-api.de/api/interpreter"

def map_tags(tags: dict) -> dict:
    return {
        "is_free": tags.get("fee") == "no" if "fee" in tags else None,
        "wheelchair": tags.get("wheelchair") == "yes" if "wheelchair" in tags else None,
        "opening_hours": tags.get("opening_hours"),
        "name": tags.get("name"),
    }

def fetch(bbox: str):
    q = f"[out:json];node[amenity=toilets]({bbox});out;"
    return httpx.post(OVERPASS, data={"data": q}, timeout=60).json()

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--bbox", default="10.3,106.3,11.2,107.1")
    print(f"fetch {ap.parse_args().bbox} via Overpass, normalize with map_tags, dedup 30m, upsert source=OSM")
