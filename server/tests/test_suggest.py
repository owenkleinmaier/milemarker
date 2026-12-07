import asyncio
from typing import Any

import pytest
from fastapi.testclient import TestClient

from milemarker_server.cache import RateLimiter
from milemarker_server.geocode import Geocoder
from milemarker_server.main import Services, create_app
from milemarker_server.models import NoRoom, Place, UpstreamError
from milemarker_server.suggest import SuggestRequest, build_prompt, check_stops, propose_stops

SEATTLE = Place(name="Seattle", lat=47.6038, lon=-122.33, state="WA")
AUSTIN = Place(name="Austin", lat=30.2711, lon=-97.7437, state="TX")

FIVE_PARKS = [
    {"name": "Olympic National Park", "state": "WA", "days": 2, "reason": "rainforest"},
    {"name": "Mount Rainier National Park", "state": "WA", "days": 1, "reason": "glaciers"},
    {"name": "Crater Lake National Park", "state": "OR", "days": 1, "reason": "deep lake"},
    {"name": "Redwood National Park", "state": "CA", "days": 2, "reason": "tall trees"},
    {"name": "Yosemite National Park", "state": "CA", "days": 3, "reason": "granite"},
]


class FakeLLM:
    def __init__(self, *answers: Any) -> None:
        self.answers = list(answers)
        self.prompts: list[str] = []

    async def propose(self, prompt: str) -> Any:
        self.prompts.append(prompt)
        return self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]


def request(**overrides: Any) -> SuggestRequest:
    base: dict[str, Any] = {
        "interests": "national parks, big trees",
        "start": SEATTLE,
        "end": AUSTIN,
        "startDate": "2027-06-01",
        "endDate": "2027-06-21",
        "maxDriveHoursPerDay": 8,
        "baseline": {"days": 6, "cost": 1000, "dayCost": 165},
    }
    return SuggestRequest(**{**base, **overrides})


@pytest.fixture
def geocoder(http, clock) -> Geocoder:
    return Geocoder(http, "milemarker-test/0.1", RateLimiter(1.0, clock=clock, sleep=clock.sleep))


def run_check(stops: list[dict[str, Any]], geocoder: Geocoder, req: SuggestRequest | None = None):
    proposal = asyncio.run(propose_stops(FakeLLM({"stops": stops}), req or request()))
    return asyncio.run(check_stops(proposal, req or request(), geocoder))


def test_five_real_places_all_accepted(geocoder):
    result = run_check(FIVE_PARKS, geocoder)
    assert [s.name for s in result.accepted] == [p["name"] for p in FIVE_PARKS]
    assert result.rejected == []
    assert result.accepted[2].place.state == "OR"
    assert result.accepted[0].reason == "rainforest"


def test_made_up_park_is_not_found(geocoder):
    stops = [
        *FIVE_PARKS[:3],
        {"name": "Crystal Dragon National Park", "state": "WY", "days": 1, "reason": "x"},
    ]
    result = run_check(stops, geocoder)
    assert [(r.name, r.code) for r in result.rejected] == [
        ("Crystal Dragon National Park", "not-found")
    ]


def test_banff_is_outside_us_by_state(geocoder):
    stops = [
        *FIVE_PARKS[:3],
        {"name": "Banff National Park", "state": "Alberta", "days": 2, "reason": "x"},
    ]
    result = run_check(stops, geocoder)
    assert [(r.name, r.code) for r in result.rejected] == [("Banff National Park", "outside-us")]


def test_banff_is_outside_us_even_with_a_us_state(geocoder):
    stops = [
        *FIVE_PARKS[:3],
        {"name": "Banff National Park", "state": "MT", "days": 2, "reason": "x"},
    ]
    result = run_check(stops, geocoder)
    assert [(r.name, r.code) for r in result.rejected] == [("Banff National Park", "outside-us")]


def test_far_stop_on_short_trip_is_too_far(geocoder):
    req = request(
        end=SEATTLE, endDate="2027-06-04", baseline={"days": 1, "cost": 0, "dayCost": 165}
    )
    stops = [
        *FIVE_PARKS[:2],
        {"name": "Acadia National Park", "state": "ME", "days": 1, "reason": "x"},
    ]
    result = run_check(stops, geocoder, req)
    rejected = {r.name: r for r in result.rejected}
    assert rejected["Acadia National Park"].code == "too-far"
    assert "1,760" in rejected["Acadia National Park"].why


def test_duplicate_kept_once(geocoder):
    stops = [*FIVE_PARKS[:3], {**FIVE_PARKS[0], "name": "olympic national park "}]
    result = run_check(stops, geocoder)
    assert len(result.accepted) == 3
    assert [r.code for r in result.rejected] == ["duplicate"]


def test_zero_days_becomes_one_day(geocoder):
    result = run_check([*FIVE_PARKS[:3], {**FIVE_PARKS[4], "days": 0}], geocoder)
    assert result.rejected == []
    assert result.accepted[3].days == 1


def test_malformed_answer_is_retried_once():
    llm = FakeLLM({"stops": "nope"}, {"stops": FIVE_PARKS})
    proposal = asyncio.run(propose_stops(llm, request()))
    assert len(proposal.stops) == 5
    assert len(llm.prompts) == 2
    assert "invalid" in llm.prompts[1]


def test_malformed_twice_is_a_clear_error():
    llm = FakeLLM(None)
    with pytest.raises(UpstreamError, match="malformed"):
        asyncio.run(propose_stops(llm, request()))
    assert len(llm.prompts) == 2


def test_more_stops_than_room_counts_as_malformed():
    tight = request(endDate="2027-06-08")
    with pytest.raises(UpstreamError):
        asyncio.run(propose_stops(FakeLLM({"stops": FIVE_PARKS[:3]}), tight))


def test_room_is_dates_minus_the_drive():
    prompt = build_prompt(request())
    assert "at most 15 days" in prompt
    assert "1 to 8 stops" in prompt


def test_budget_shrinks_the_room():
    prompt = build_prompt(request(budget=1400))
    assert "at most 2 days" in prompt
    assert "1 to 2 stops" in prompt
    assert "$165" in prompt


def test_no_room_in_the_dates_skips_the_model():
    llm = FakeLLM({"stops": FIVE_PARKS})
    with pytest.raises(NoRoom, match="6 of your 6 days"):
        asyncio.run(propose_stops(llm, request(endDate="2027-06-06")))
    assert llm.prompts == []


def test_no_room_in_the_budget_says_so():
    with pytest.raises(NoRoom, match="budget"):
        asyncio.run(propose_stops(FakeLLM({"stops": FIVE_PARKS}), request(budget=1100)))


def test_stop_days_are_trimmed_to_fit_the_room():
    stops = [{**p, "days": 3} for p in FIVE_PARKS[:3]]
    proposal = asyncio.run(propose_stops(FakeLLM({"stops": stops}), request(endDate="2027-06-11")))
    assert [s.days for s in proposal.stops] == [1, 2, 2]


def test_no_room_endpoint_is_a_clear_error(geocoder):
    client = TestClient(
        create_app(Services(geocoder=geocoder, proposer=FakeLLM({"stops": FIVE_PARKS})))
    )
    res = client.post("/api/suggest", json=request(endDate="2027-06-06").model_dump(mode="json"))
    assert res.status_code == 422
    assert "no room" in res.json()["error"]


def test_previous_round_is_in_the_prompt():
    llm = FakeLLM({"stops": FIVE_PARKS})
    previous = {"stops": FIVE_PARKS[:3], "problems": ["You reach Austin 2 days late."]}
    asyncio.run(propose_stops(llm, request(previous=previous)))
    assert "2 days late" in llm.prompts[0]
    assert "Crater Lake National Park" in llm.prompts[0]


def test_suggest_endpoint(geocoder):
    client = TestClient(
        create_app(Services(geocoder=geocoder, proposer=FakeLLM({"stops": FIVE_PARKS})))
    )
    body = request().model_dump(mode="json")
    res = client.post("/api/suggest", json=body)
    assert res.status_code == 200
    data = res.json()
    assert len(data["accepted"]) == 5
    assert data["accepted"][0]["place"]["state"] == "WA"


def test_suggest_endpoint_without_llm_key_is_clear_error(geocoder):
    client = TestClient(create_app(Services(geocoder=geocoder, proposer=None)))
    res = client.post("/api/suggest", json=request().model_dump(mode="json"))
    assert res.status_code == 503
    assert "ANTHROPIC_API_KEY" in res.json()["error"]


def test_hawaii_is_rejected_as_not_drivable(geocoder):
    req = request(start=SEATTLE, end=SEATTLE, endDate="2027-06-30")
    stops = [
        *FIVE_PARKS[:3],
        {"name": "Hawaii Volcanoes National Park", "state": "HI", "days": 2, "reason": "lava"},
    ]
    result = run_check(stops, geocoder, req)
    assert [r.code for r in result.rejected] == ["too-far"]
    assert "drive" in result.rejected[0].why


def test_reversed_dates_are_rejected():
    with pytest.raises(ValueError):
        request(startDate="2027-06-21", endDate="2027-06-01")


def test_previous_round_size_is_capped():
    huge = {"stops": FIVE_PARKS, "problems": ["x" * 5000]}
    with pytest.raises(ValueError):
        request(previous=huge)
    many = {"stops": FIVE_PARKS, "problems": ["x"] * 100}
    with pytest.raises(ValueError):
        request(previous=many)


OLYMPIC = Place(name="Olympic National Park", lat=47.793, lon=-123.537, state="WA")


def add_request(**overrides: Any) -> SuggestRequest:
    existing = [{"name": OLYMPIC.name, "place": OLYMPIC, "days": 2}]
    return request(existing=existing, **overrides)


def test_add_mode_prompt_lists_the_trip_and_asks_for_1_to_3():
    prompt = build_prompt(add_request())
    assert "Olympic National Park (2 days)" in prompt
    assert "1 to 3 new stops" in prompt
    assert "1 to 8" in build_prompt(request())


def test_add_mode_takes_a_single_stop():
    proposal = asyncio.run(propose_stops(FakeLLM({"stops": FIVE_PARKS[2:3]}), add_request()))
    assert [s.name for s in proposal.stops] == ["Crater Lake National Park"]


def test_add_mode_refuses_more_than_3_and_trip_mode_takes_one():
    with pytest.raises(UpstreamError):
        asyncio.run(propose_stops(FakeLLM({"stops": FIVE_PARKS[:4]}), add_request()))
    proposal = asyncio.run(propose_stops(FakeLLM({"stops": FIVE_PARKS[:1]}), request()))
    assert len(proposal.stops) == 1


def test_add_mode_rejects_a_stop_already_on_the_trip(geocoder):
    req = add_request()
    stops = [FIVE_PARKS[0], FIVE_PARKS[2]]
    proposal = asyncio.run(propose_stops(FakeLLM({"stops": stops}), req))
    result = asyncio.run(check_stops(proposal, req, geocoder))
    assert [r.code for r in result.rejected] == ["duplicate"]
    assert [a.name for a in result.accepted] == ["Crater Lake National Park"]


def test_existing_stop_list_is_capped():
    many = [{"name": f"x{i}", "place": OLYMPIC, "days": 1} for i in range(40)]
    with pytest.raises(ValueError):
        request(existing=many)
