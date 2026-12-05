from typing import Any, TypedDict

import httpx

from .cache import TTLCache
from .models import UpstreamError

EIA_URL = "https://api.eia.gov/v2/petroleum/pri/gnd/data/"
DAY = 86_400

# EIA weekly regular retail series that exist (checked against the duoarea facet list, 2026-12)
STATE_SERIES = {"CA", "CO", "FL", "MA", "MN", "NY", "OH", "TX", "WA"}

PADD = {
    **dict.fromkeys(["CT", "ME", "MA", "NH", "RI", "VT"], "R10"),
    **dict.fromkeys(["DE", "DC", "MD", "NJ", "NY", "PA"], "R10"),
    **dict.fromkeys(["FL", "GA", "NC", "SC", "VA", "WV"], "R10"),
    **dict.fromkeys(
        ["IL", "IN", "IA", "KS", "KY", "MI", "MN", "MO", "NE", "ND", "SD", "OH", "OK", "TN", "WI"],
        "R20",
    ),
    **dict.fromkeys(["AL", "AR", "LA", "MS", "NM", "TX"], "R30"),
    **dict.fromkeys(["CO", "ID", "MT", "UT", "WY"], "R40"),
    **dict.fromkeys(["AK", "AZ", "CA", "HI", "NV", "OR", "WA"], "R50"),
}

SUBREGION = {
    **dict.fromkeys(["CT", "ME", "MA", "NH", "RI", "VT"], "R1X"),
    **dict.fromkeys(["DE", "DC", "MD", "NJ", "NY", "PA"], "R1Y"),
    **dict.fromkeys(["FL", "GA", "NC", "SC", "VA", "WV"], "R1Z"),
    **dict.fromkeys(["AK", "AZ", "HI", "NV", "OR", "WA"], "R5XCA"),
}


class StatePrice(TypedDict):
    price: float
    source: str
    asOf: str


def series_order(state: str) -> list[str]:
    order = [f"S{state}"] if state in STATE_SERIES else []
    if state in SUBREGION:
        order.append(SUBREGION[state])
    return [*order, PADD[state], "NUS"]


def eia_params(api_key: str) -> dict[str, str]:
    return {
        "api_key": api_key,
        "frequency": "weekly",
        "data[0]": "value",
        "facets[product][]": "EPMR",
        "sort[0][column]": "period",
        "sort[0][direction]": "desc",
        "length": "120",
    }


def latest_by_area(body: dict[str, Any]) -> dict[str, tuple[float, str, str]]:
    """duoarea -> (price, week, area name) for the newest week each area reports."""
    out: dict[str, tuple[float, str, str]] = {}
    for row in body.get("response", {}).get("data", []):
        area, period, value = row.get("duoarea"), row.get("period"), row.get("value")
        try:
            price = float(value)
        except (TypeError, ValueError):
            continue
        if not area or not period:
            continue
        if area not in out or period > out[area][1]:
            out[area] = (price, str(period), str(row.get("area-name", area)))
    return out


def prices_by_state(latest: dict[str, tuple[float, str, str]]) -> dict[str, StatePrice]:
    out: dict[str, StatePrice] = {}
    for state in PADD:
        for series in series_order(state):
            if series in latest:
                price, week, name = latest[series]
                out[state] = {"price": price, "source": f"EIA {series} ({name})", "asOf": week}
                break
    return out


class GasPrices:
    def __init__(self, client: httpx.AsyncClient, api_key: str) -> None:
        self.client = client
        self.api_key = api_key
        self.cache: TTLCache[dict[str, StatePrice]] = TTLCache(DAY)

    async def get(self) -> dict[str, StatePrice]:
        cached = self.cache.get("all")
        if cached is not None:
            return cached
        if not self.api_key:
            raise UpstreamError("Live gas prices need EIA_API_KEY set in the server's .env.")
        try:
            res = await self.client.get(EIA_URL, params=eia_params(self.api_key))
            res.raise_for_status()
            prices = prices_by_state(latest_by_area(res.json()))
        except (httpx.HTTPError, ValueError) as e:
            raise UpstreamError("Live gas prices are unavailable right now.") from e
        if not prices:
            raise UpstreamError("EIA returned no gas prices.")
        self.cache.put("all", prices)
        return prices
