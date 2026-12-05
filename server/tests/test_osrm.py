import asyncio

import pytest
from fastapi.testclient import TestClient

from milemarker_server.cache import RateLimiter
from milemarker_server.geocode import Geocoder
from milemarker_server.main import Services, create_app
from milemarker_server.models import Point, UpstreamError
from milemarker_server.osrm import Router

PACIFIC = [
    Point(lat=47.6038, lon=-122.3300),
    Point(lat=47.7930, lon=-123.5370),
    Point(lat=46.8523, lon=-121.7145),
    Point(lat=42.9315, lon=-122.1282),
    Point(lat=41.7728, lon=-124.0526),
    Point(lat=37.8378, lon=-119.5168),
    Point(lat=30.2711, lon=-97.7437),
]


def make_router(http) -> Router:
    return Router(http, "https://router.project-osrm.org")


def test_matrix_in_hours_and_miles(http):
    m = asyncio.run(make_router(http).matrix(PACIFIC))
    assert len(m["hours"]) == 7 and len(m["hours"][0]) == 7
    assert m["hours"][0][0] == 0
    seattle_austin = m["miles"][0][6]
    assert seattle_austin is not None and 2000 < seattle_austin < 2400
    assert m["hours"][0][6] is not None and 30 < m["hours"][0][6] < 40


def test_matrix_is_cached(http, recorded):
    router = make_router(http)

    async def run():
        await router.matrix(PACIFIC)
        await router.matrix(PACIFIC)

    asyncio.run(run())
    assert len(recorded.calls) == 1


def test_route_geometry_is_lat_lon(http):
    r = asyncio.run(make_router(http).route(PACIFIC))
    lat, lon = r["geometry"][0]
    assert 47 < lat < 48 and -123 < lon < -122
    assert r["miles"] > 2000


def test_upstream_failure_raises(http, recorded):
    recorded.fail_hosts.add("router.project-osrm.org")
    with pytest.raises(UpstreamError):
        asyncio.run(make_router(http).matrix(PACIFIC))


def test_endpoints(http, recorded, clock):
    geo = Geocoder(http, "t", RateLimiter(1.0, clock=clock, sleep=clock.sleep))
    client = TestClient(create_app(Services(geocoder=geo, router=make_router(http))))
    body = {"points": [p.model_dump() for p in PACIFIC]}
    assert client.post("/api/matrix", json=body).status_code == 200
    assert client.post("/api/route", json=body).json()["geometry"]
    assert client.post("/api/matrix", json={"points": body["points"][:1]}).status_code == 400
    recorded.fail_hosts.add("router.project-osrm.org")
    fresh = TestClient(create_app(Services(geocoder=geo, router=make_router(http))))
    res = fresh.post("/api/route", json=body)
    assert res.status_code == 502
    assert res.json() == {"error": "Road routing is unavailable right now."}


def test_osrm_400_with_no_segment_says_couldnt_connect():
    import httpx

    def handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"code": "NoSegment", "message": "no segment"})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    with pytest.raises(UpstreamError, match="couldn't connect"):
        asyncio.run(make_router(client).matrix(PACIFIC[:2]))


def test_route_asks_for_full_road_geometry_rounded_to_5_decimals():
    import httpx

    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        coords = [[-122.123456789, 47.987654321], [-97.7437, 30.2711]]
        route = {"geometry": {"coordinates": coords}, "duration": 3600, "distance": 1609.344}
        return httpx.Response(200, json={"code": "Ok", "routes": [route]})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    r = asyncio.run(make_router(client).route(PACIFIC[:2]))
    assert seen[0].url.params["overview"] == "full"
    assert r["geometry"][0] == [47.98765, -122.12346]


def test_route_gives_miles_per_leg(http):
    r = asyncio.run(make_router(http).route(PACIFIC))
    assert len(r["legMiles"]) == len(PACIFIC) - 1
    assert abs(sum(r["legMiles"]) - r["miles"]) < 1
