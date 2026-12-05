from typing import Any

import httpx

from .cache import TTLCache
from .models import Point, UpstreamError

DAY = 86_400
METERS_PER_MILE = 1609.344
ROUTE_PARAMS = {"overview": "full", "geometries": "geojson"}


def _coords(points: list[Point]) -> str:
    return ";".join(f"{p.lon:.5f},{p.lat:.5f}" for p in points)


def _scale(rows: list[list[float | None]], factor: float) -> list[list[float | None]]:
    return [[None if v is None else v / factor for v in row] for row in rows]


class Router:
    """OSRM table and route lookups, cached by coordinates."""

    def __init__(self, client: httpx.AsyncClient, base_url: str) -> None:
        self.client = client
        self.base_url = base_url
        self.cache: TTLCache[dict[str, Any]] = TTLCache(DAY)

    async def _get(self, path: str, params: dict[str, str]) -> dict[str, Any]:
        key = path + str(sorted(params.items()))
        cached = self.cache.get(key)
        if cached is not None:
            return cached
        try:
            res = await self.client.get(self.base_url + path, params=params)
            if res.status_code >= 500:
                res.raise_for_status()
            body: dict[str, Any] = res.json()
        except (httpx.HTTPError, ValueError) as e:
            raise UpstreamError("Road routing is unavailable right now.") from e
        if body.get("code") != "Ok":
            raise UpstreamError("Road routing couldn't connect these places.")
        self.cache.put(key, body)
        return body

    async def matrix(self, points: list[Point]) -> dict[str, list[list[float | None]]]:
        path = f"/table/v1/driving/{_coords(points)}"
        body = await self._get(path, {"annotations": "duration,distance"})
        return {
            "hours": _scale(body["durations"], 3600),
            "miles": _scale(body["distances"], METERS_PER_MILE),
        }

    async def route(self, points: list[Point]) -> dict[str, Any]:
        path = f"/route/v1/driving/{_coords(points)}"
        body = await self._get(path, ROUTE_PARAMS)
        best = body["routes"][0]
        return {
            "geometry": [
                [round(lat, 5), round(lon, 5)] for lon, lat in best["geometry"]["coordinates"]
            ],
            "hours": best["duration"] / 3600,
            "miles": best["distance"] / METERS_PER_MILE,
            "legMiles": [leg["distance"] / METERS_PER_MILE for leg in best.get("legs", [])],
        }
