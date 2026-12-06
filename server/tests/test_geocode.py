import asyncio

import pytest
from fastapi.testclient import TestClient

from milemarker_server.cache import RateLimiter
from milemarker_server.geocode import Geocoder, parse_results
from milemarker_server.main import Services, create_app
from milemarker_server.models import UpstreamError


def make_geocoder(http, clock) -> Geocoder:
    return Geocoder(http, "milemarker-test/0.1", RateLimiter(1.0, clock=clock, sleep=clock.sleep))


def test_search_returns_us_places_with_state(http, clock):
    places = asyncio.run(make_geocoder(http, clock).search("Seattle"))
    assert [(p.name, p.state) for p in places] == [("Seattle", "WA")]


def test_top_five_and_real_user_agent(http, clock, recorded):
    places = asyncio.run(make_geocoder(http, clock).search("Austin"))
    assert len(places) <= 5
    assert places[0].state == "TX"
    req = recorded.calls[0]
    assert req.url.params["countrycodes"] == "us"
    assert req.url.params["limit"] == "5"
    assert req.headers["User-Agent"] == "milemarker-test/0.1"


def test_calls_are_spaced_one_second_apart(http, clock):
    geo = make_geocoder(http, clock)

    async def run():
        await geo.search("Seattle")
        await geo.search("Austin")
        await geo.search("Yosemite National Park, CA")

    asyncio.run(run())
    assert clock.sleeps == [pytest.approx(1.0), pytest.approx(1.0)]


def test_repeat_query_is_cached(http, clock, recorded):
    geo = make_geocoder(http, clock)

    async def run():
        await geo.search("Seattle")
        await geo.search("  seattle ")

    asyncio.run(run())
    assert len(recorded.calls) == 1


def test_country_of_banff_is_canada(http, clock):
    assert asyncio.run(make_geocoder(http, clock).country_of("Banff National Park")) == "ca"


def test_upstream_failure_raises(http, clock, recorded):
    recorded.fail_hosts.add("nominatim.openstreetmap.org")
    with pytest.raises(UpstreamError):
        asyncio.run(make_geocoder(http, clock).search("Seattle"))


def make_client(http, clock) -> TestClient:
    return TestClient(create_app(Services(geocoder=make_geocoder(http, clock))))


def test_geocode_endpoint(http, clock):
    res = make_client(http, clock).get("/api/geocode", params={"q": "Seattle"})
    assert res.status_code == 200
    assert res.json()["results"][0] == {
        "name": "Seattle",
        "lat": pytest.approx(47.6, abs=0.1),
        "lon": pytest.approx(-122.33, abs=0.1),
        "state": "WA",
    }


def test_geocode_endpoint_upstream_error_is_json(http, clock, recorded):
    recorded.fail_hosts.add("nominatim.openstreetmap.org")
    res = make_client(http, clock).get("/api/geocode", params={"q": "Seattle"})
    assert res.status_code == 502
    assert res.json() == {"error": "Place search is unavailable right now."}


def test_geocode_endpoint_needs_a_query(http, clock):
    res = make_client(http, clock).get("/api/geocode", params={"q": " "})
    assert res.status_code == 400
    assert "error" in res.json()


def item(name: str, lat: float, lon: float, state: str = "California") -> dict:
    return {"name": name, "lat": str(lat), "lon": str(lon), "address": {"state": state}}


def test_near_duplicates_with_the_same_label_are_dropped():
    places = parse_results(
        [
            item("Bloomington", 34.0592, -117.4030),
            item("Bloomington", 34.0637, -117.3958),
            item("Bloomington", 39.1670, -86.5343, "Indiana"),
        ]
    )
    assert [(p.name, p.state) for p in places] == [("Bloomington", "CA"), ("Bloomington", "IN")]


def test_same_name_far_apart_in_one_state_is_kept():
    places = parse_results(
        [item("Springfield", 37.2, -93.3, "Missouri"), item("Springfield", 39.9, -91.6, "Missouri")]
    )
    assert len(places) == 2
