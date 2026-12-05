"""Record real OSRM and EIA responses into tests/fixtures/upstream.

Run once from server/: PYTHONPATH=. uv run python scripts/record_upstream.py
EIA uses EIA_API_KEY if set, else EIA's public DEMO_KEY. The key is never written to disk.
"""

import json
import os
from pathlib import Path

import httpx

from milemarker_server.gas import EIA_URL, eia_params
from milemarker_server.models import Point
from milemarker_server.osrm import _coords

OUT = Path(__file__).parent.parent / "tests" / "fixtures" / "upstream"
OSRM = "https://router.project-osrm.org"
PACIFIC = [
    (47.6038, -122.3300),  # Seattle
    (47.7930, -123.5370),  # Olympic
    (46.8523, -121.7145),  # Mount Rainier
    (42.9315, -122.1282),  # Crater Lake
    (41.7728, -124.0526),  # Redwood
    (37.8378, -119.5168),  # Yosemite
    (30.2711, -97.7437),  # Austin
]


def coords(points: list[tuple[float, float]]) -> str:
    return _coords([Point(lat=lat, lon=lon) for lat, lon in points])


def save(name: str, match: str, body: object) -> None:
    (OUT / f"{name}.json").write_text(json.dumps({"match": match, "body": body}, indent=1))
    print("saved", name)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=60) as client:
        path = f"/table/v1/driving/{coords(PACIFIC)}"
        body = client.get(OSRM + path, params={"annotations": "duration,distance"}).json()
        save("osrm-table", path, body)
        path = f"/route/v1/driving/{coords(PACIFIC)}"
        # simplified keeps the fixture small (the app asks for full); the response shape is the same
        params = {"overview": "simplified", "geometries": "geojson"}
        save("osrm-route", path, client.get(OSRM + path, params=params).json())
        key = os.environ.get("EIA_API_KEY") or "DEMO_KEY"
        save("eia-gas", "api.eia.gov", client.get(EIA_URL, params=eia_params(key)).json())


if __name__ == "__main__":
    main()
