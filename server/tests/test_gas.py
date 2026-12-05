import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from milemarker_server.cache import RateLimiter
from milemarker_server.gas import (
    PADD,
    STATE_SERIES,
    GasPrices,
    latest_by_area,
    prices_by_state,
    series_order,
)
from milemarker_server.geocode import Geocoder
from milemarker_server.main import Services, create_app
from milemarker_server.models import UpstreamError
from milemarker_server.states import US_STATES
from tests.conftest import FIXTURES

RECORDED = json.loads((FIXTURES / "upstream" / "eia-gas.json").read_text())["body"]


def test_mapping_covers_all_51_codes():
    assert set(PADD) == set(US_STATES)
    assert len(US_STATES) == 51
    for state in US_STATES:
        assert series_order(state)[-1] == "NUS"


def test_fallback_order():
    assert series_order("WA") == ["SWA", "R5XCA", "R50", "NUS"]
    assert series_order("OR") == ["R5XCA", "R50", "NUS"]
    assert series_order("CA") == ["SCA", "R50", "NUS"]
    assert series_order("ME") == ["R1X", "R10", "NUS"]
    assert series_order("DC") == ["R1Y", "R10", "NUS"]
    assert series_order("GA") == ["R1Z", "R10", "NUS"]
    assert series_order("TX") == ["STX", "R30", "NUS"]
    assert series_order("KS") == ["R20", "NUS"]
    assert STATE_SERIES == {"CA", "CO", "FL", "MA", "MN", "NY", "OH", "TX", "WA"}


def test_parse_recorded_response_takes_latest_week():
    latest = latest_by_area(RECORDED)
    assert {"NUS", "SWA", "R5XCA", "R1X", "R20"} <= set(latest)
    price, as_of, _ = latest["NUS"]
    assert 2.0 < price < 6.0
    rows = [r for r in RECORDED["response"]["data"] if r["duoarea"] == "NUS"]
    assert as_of == max(r["period"] for r in rows)


def test_all_51_states_get_a_price_with_source():
    prices = prices_by_state(latest_by_area(RECORDED))
    assert set(prices) == set(US_STATES)
    assert prices["WA"]["source"].startswith("EIA SWA")
    assert prices["OR"]["source"].startswith("EIA R5XCA")
    assert all(p["asOf"] for p in prices.values())


def test_missing_state_series_falls_back_to_region():
    latest = latest_by_area(RECORDED)
    del latest["SWA"]
    assert prices_by_state(latest)["WA"]["source"].startswith("EIA R5XCA")
    del latest["R5XCA"]
    del latest["R50"]
    assert prices_by_state(latest)["WA"]["source"].startswith("EIA NUS")


def make_gas(http, key="test-key") -> GasPrices:
    return GasPrices(http, key)


def test_cached_for_a_day(http, recorded):
    gas = make_gas(http)

    async def run():
        await gas.get()
        await gas.get()

    asyncio.run(run())
    assert len(recorded.calls) == 1
    assert recorded.calls[0].url.params["api_key"] == "test-key"


def test_no_key_is_a_clear_error(http):
    with pytest.raises(UpstreamError, match="EIA_API_KEY"):
        asyncio.run(make_gas(http, key="").get())


def test_gas_endpoint(http, recorded, clock):
    geo = Geocoder(http, "t", RateLimiter(1.0, clock=clock, sleep=clock.sleep))
    client = TestClient(create_app(Services(geocoder=geo, gas=make_gas(http))))
    res = client.get("/api/gas-prices")
    assert res.status_code == 200
    assert len(res.json()["prices"]) == 51
    recorded.fail_hosts.add("api.eia.gov")
    fresh = TestClient(create_app(Services(geocoder=geo, gas=make_gas(http))))
    bad = fresh.get("/api/gas-prices")
    assert bad.status_code == 502
    assert "error" in bad.json()


def test_non_numeric_value_skips_the_row_instead_of_failing():
    body = {
        "response": {
            "data": [
                {"duoarea": "SCA", "period": "2026-11-30", "value": "", "area-name": "CA"},
                {"duoarea": "SCA", "period": "2026-11-23", "value": "4.9", "area-name": "CA"},
            ]
        }
    }
    assert latest_by_area(body)["SCA"][:2] == (4.9, "2026-11-23")
