from typing import Any

import httpx

from .cache import RateLimiter, TTLCache
from .models import Place, UpstreamError
from .states import state_code

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
DAY = 86_400
NEAR_DEGREES = 0.25  # about 15 miles; closer results with the same label are the same town


def parse_results(items: list[dict[str, Any]]) -> list[Place]:
    places: list[Place] = []
    for item in items:
        address = item.get("address") or {}
        iso = str(address.get("ISO3166-2-lvl4", ""))
        state = state_code(iso.removeprefix("US-")) if iso.startswith("US-") else None
        state = state or state_code(str(address.get("state", "")))
        if state is None:
            continue
        name = item.get("name") or str(item.get("display_name", "")).split(",")[0]
        place = Place(name=name, lat=float(item["lat"]), lon=float(item["lon"]), state=state)
        if not any(same_town(place, p) for p in places):
            places.append(place)
    return places


def same_town(a: Place, b: Place) -> bool:
    return (
        a.name == b.name
        and a.state == b.state
        and abs(a.lat - b.lat) < NEAR_DEGREES
        and abs(a.lon - b.lon) < NEAR_DEGREES
    )


class Geocoder:
    """Nominatim search, US only, cached, at most one upstream request per second."""

    def __init__(self, client: httpx.AsyncClient, user_agent: str, limiter: RateLimiter) -> None:
        self.client = client
        self.user_agent = user_agent
        self.limiter = limiter
        self.cache: TTLCache[list[dict[str, Any]]] = TTLCache(DAY)

    async def _get(self, params: dict[str, str]) -> list[dict[str, Any]]:
        key = "&".join(f"{k}={v}" for k, v in sorted(params.items())).lower()
        cached = self.cache.get(key)
        if cached is not None:
            return cached
        await self.limiter.wait()
        try:
            res = await self.client.get(
                NOMINATIM_URL, params=params, headers={"User-Agent": self.user_agent}
            )
            res.raise_for_status()
            items: list[dict[str, Any]] = res.json()
        except (httpx.HTTPError, ValueError) as e:
            raise UpstreamError("Place search is unavailable right now.") from e
        self.cache.put(key, items)
        return items

    async def search(self, query: str, limit: int = 5) -> list[Place]:
        params = {"q": query.strip(), "format": "jsonv2", "addressdetails": "1"}
        items = await self._get({**params, "countrycodes": "us", "limit": str(limit)})
        return parse_results(items)

    async def country_of(self, query: str) -> str | None:
        """Country code of the best match anywhere in the world, e.g. 'ca' for Banff."""
        params = {"q": query.strip(), "format": "jsonv2", "addressdetails": "1", "limit": "1"}
        items = await self._get(params)
        if not items:
            return None
        return str((items[0].get("address") or {}).get("country_code", "")).lower() or None
