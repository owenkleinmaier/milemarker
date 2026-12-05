import math
from datetime import date
from typing import Annotated, Any, Literal, Protocol

from pydantic import BaseModel, Field, ValidationError, model_validator

from .geocode import Geocoder
from .models import Place, UpstreamError
from .states import state_code

ROAD_FACTOR = 1.3
MPH = 55
DUPLICATE_MILES = 1.0


class ProposedStop(BaseModel):
    name: str = Field(min_length=1)
    state: str
    days: int
    reason: str


class Proposal(BaseModel):
    stops: list[ProposedStop] = Field(min_length=3, max_length=8)


class Previous(BaseModel):
    stops: list[ProposedStop] = Field(max_length=8)
    problems: list[Annotated[str, Field(max_length=500)]] = Field(max_length=20)


class SuggestRequest(BaseModel):
    interests: str = Field(min_length=1, max_length=500)
    start: Place
    end: Place
    startDate: date
    endDate: date
    maxDriveHoursPerDay: float = Field(gt=0, le=16)
    budget: float | None = None
    previous: Previous | None = None

    @model_validator(mode="after")
    def dates_in_order(self) -> "SuggestRequest":
        if self.endDate < self.startDate:
            raise ValueError("endDate must be on or after startDate")
        return self

    def trip_days(self) -> int:
        return (self.endDate - self.startDate).days + 1


class Accepted(BaseModel):
    name: str
    state: str
    days: int
    reason: str
    place: Place


RejectCode = Literal["not-found", "outside-us", "duplicate", "bad-days", "too-far"]


class Rejected(BaseModel):
    name: str
    state: str
    reason: str
    code: RejectCode
    why: str


class SuggestResult(BaseModel):
    accepted: list[Accepted]
    rejected: list[Rejected]


class StopProposer(Protocol):
    async def propose(self, prompt: str) -> Any: ...


TOOL_NAME = "propose_stops"
TOOL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["stops"],
    "properties": {
        "stops": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["name", "state", "days", "reason"],
                "properties": {
                    "name": {"type": "string", "description": "Place name as on a map"},
                    "state": {"type": "string", "description": "Two-letter US state code"},
                    "days": {"type": "integer", "description": "Whole days to spend there"},
                    "reason": {"type": "string", "description": "One short sentence"},
                },
            },
        }
    },
}

SYSTEM_PROMPT = (
    "You plan US road trips. Propose 3 to 8 stops that match the traveler's interests and "
    f"fit the dates and daily driving limit. Answer only by calling the {TOOL_NAME} tool. "
    "Only propose real places in the 50 US states or DC, give each a two-letter state code, "
    "and leave enough days for driving between stops. Don't include the start or end city."
)


def build_prompt(req: SuggestRequest) -> str:
    lines = [
        f"Interests: {req.interests}",
        f"Start: {req.start.name}, {req.start.state}",
        f"End: {req.end.name}, {req.end.state}",
        f"Dates: {req.startDate} to {req.endDate} ({req.trip_days()} days)",
        f"Max driving: {req.maxDriveHoursPerDay:g} hours a day",
    ]
    if req.budget is not None:
        lines.append(f"Budget: ${req.budget:,.0f}")
    if req.previous:
        stops = ", ".join(f"{s.name} ({s.days} days)" for s in req.previous.stops)
        lines += [
            "",
            f"Your last proposal was: {stops}.",
            "The planner found these problems with it:",
            *[f"- {p}" for p in req.previous.problems],
            "Propose a revised set of stops that fixes them.",
        ]
    return "\n".join(lines)


async def propose_stops(llm: StopProposer, req: SuggestRequest) -> Proposal:
    prompt = build_prompt(req)
    error = ""
    for attempt in range(2):
        if attempt == 1:
            prompt += (
                f"\n\nYour previous answer was invalid ({error}). "
                f"Call {TOOL_NAME} again with 3 to 8 valid stops."
            )
        raw = await llm.propose(prompt)
        try:
            return Proposal.model_validate(raw)
        except ValidationError as e:
            error = "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors())
    raise UpstreamError("The suggestion model returned malformed stops twice. Try again.")


def road_miles(a: Place, b: Place) -> float:
    rad = math.radians
    d_lat, d_lon = rad(b.lat - a.lat), rad(b.lon - a.lon)
    h = (
        math.sin(d_lat / 2) ** 2
        + math.cos(rad(a.lat)) * math.cos(rad(b.lat)) * math.sin(d_lon / 2) ** 2
    )
    return 2 * 3958.8 * math.asin(math.sqrt(h)) * ROAD_FACTOR


def normalize(name: str) -> str:
    return " ".join(name.lower().split())


async def check_stops(proposal: Proposal, req: SuggestRequest, geocoder: Geocoder) -> SuggestResult:
    accepted: list[Accepted] = []
    rejected: list[Rejected] = []
    seen: set[str] = set()
    limit = req.trip_days() * req.maxDriveHoursPerDay * MPH

    def reject(stop: ProposedStop, code: RejectCode, why: str) -> None:
        rejected.append(Rejected(**stop.model_dump(), code=code, why=why))

    for stop in proposal.stops:
        key = normalize(stop.name)
        if key in seen:
            reject(stop, "duplicate", f"{stop.name} is already on the list.")
            continue
        seen.add(key)
        if stop.days < 1:
            reject(stop, "bad-days", f"{stop.name} needs at least 1 day.")
            continue
        state = state_code(stop.state)
        if state is None:
            reject(stop, "outside-us", f"{stop.name} is outside the US ({stop.state}).")
            continue
        if state == "HI":
            reject(stop, "too-far", f"{stop.name} is in Hawaii; you can't drive there.")
            continue
        found = await geocoder.search(f"{stop.name}, {state}", limit=1)
        if not found:
            country = await geocoder.country_of(stop.name)
            if country and country != "us":
                reject(stop, "outside-us", f"{stop.name} is outside the US.")
            else:
                reject(stop, "not-found", f"Couldn't find {stop.name} in {state}.")
            continue
        place = found[0]
        if any(road_miles(place, a.place) / ROAD_FACTOR < DUPLICATE_MILES for a in accepted):
            reject(stop, "duplicate", f"{stop.name} is the same spot as another stop.")
            continue
        detour = road_miles(req.start, place) + road_miles(place, req.end)
        if detour > limit:
            reject(
                stop,
                "too-far",
                f"Reaching {stop.name} and going on to {req.end.name} is about {detour:,.0f} "
                f"road miles; {req.trip_days()} days at {req.maxDriveHoursPerDay:g} h/day "
                f"covers at most {limit:,.0f}.",
            )
            continue
        accepted.append(Accepted(**stop.model_dump(exclude={"state"}), state=state, place=place))

    return SuggestResult(accepted=accepted, rejected=rejected)
