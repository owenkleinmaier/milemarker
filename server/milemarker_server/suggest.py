import math
from datetime import date
from typing import Annotated, Any, Literal, Protocol

from pydantic import BaseModel, Field, ValidationError, model_validator

from .geocode import Geocoder
from .models import NoRoom, Place, UpstreamError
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
    stops: list[ProposedStop] = Field(min_length=1, max_length=8)


class ExistingStop(BaseModel):
    name: str = Field(max_length=200)
    place: Place
    days: int


class Previous(BaseModel):
    stops: list[ProposedStop] = Field(max_length=8)
    problems: list[Annotated[str, Field(max_length=500)]] = Field(max_length=20)


class Baseline(BaseModel):
    """The trip as it is now, without new stops: its length, cost, and what one more day costs."""

    days: int = Field(ge=1, le=400)
    cost: float = Field(ge=0)
    dayCost: float = Field(gt=0)


class SuggestRequest(BaseModel):
    interests: str = Field(min_length=1, max_length=500)
    start: Place
    end: Place
    startDate: date
    endDate: date
    maxDriveHoursPerDay: float = Field(gt=0, le=16)
    budget: float | None = None
    baseline: Baseline
    previous: Previous | None = None
    existing: list[ExistingStop] | None = Field(default=None, max_length=20)

    @model_validator(mode="after")
    def dates_in_order(self) -> "SuggestRequest":
        if self.endDate < self.startDate:
            raise ValueError("endDate must be on or after startDate")
        return self

    def trip_days(self) -> int:
        return (self.endDate - self.startDate).days + 1

    def date_room(self) -> int:
        return self.trip_days() - self.baseline.days

    def money_room(self) -> int | None:
        if self.budget is None:
            return None
        return math.floor((self.budget - self.baseline.cost) / self.baseline.dayCost)

    def room(self) -> int:
        """Whole days left for stops, after the drive and within the budget."""
        money = self.money_room()
        return self.date_room() if money is None else min(self.date_room(), money)

    def stop_range(self) -> tuple[int, int]:
        """Up to 8 stops for a new trip, 3 when adding, and never more than the room."""
        return 1, min(3 if self.existing is not None else 8, self.room())


class Accepted(BaseModel):
    name: str
    state: str
    days: int
    reason: str
    place: Place


RejectCode = Literal["not-found", "outside-us", "duplicate", "too-far"]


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
    "You plan US road trips. Propose as many stops as the request asks for, matching the "
    "traveler's interests and fitting the dates and daily driving limit. "
    f"Answer only by calling the {TOOL_NAME} tool. "
    "Only propose real places in the 50 US states or DC, give each a two-letter state code, "
    "and give each stop at least 1 day. Stops off the direct route add driving days, so when "
    "there is little room stay close to it. Don't include the start or end city."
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
    b = req.baseline
    lines.append(
        f"Room for stops: at most {req.room()} days in total. The drive alone takes "
        f"{b.days} of the {req.trip_days()} days"
        + (
            f" and costs about ${b.cost:,.0f}; each stop day adds about ${b.dayCost:,.0f}."
            if req.budget is not None
            else "."
        )
    )
    lo, hi = req.stop_range()
    if req.existing is not None:
        stops = ", ".join(f"{s.name} ({s.days} days)" for s in req.existing) or "none yet"
        lines += [
            f"The trip already has these stops: {stops}.",
            f"Propose {lo} to {hi} new stops to add to it. Don't repeat any of them.",
        ]
    else:
        lines.append(f"Propose {lo} to {hi} stops.")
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


def no_room_message(req: SuggestRequest) -> str:
    b = req.baseline
    if req.date_room() < 1:
        return (
            f"There's no room for stops: the trip already takes {b.days} of your "
            f"{req.trip_days()} days at {req.maxDriveHoursPerDay:g} h of driving a day. "
            "Pick a later end date or drive longer each day."
        )
    return (
        f"There's no room for stops in the budget: the trip already costs about "
        f"${b.cost:,.0f} of your ${req.budget:,.0f}, and a stop day adds about "
        f"${b.dayCost:,.0f}. Raise the budget to fit stops."
    )


def fit_to_room(stops: list[ProposedStop], room: int) -> None:
    """Every stop gets at least 1 day; the longest stops give up days until the total fits."""
    for s in stops:
        s.days = max(1, s.days)
    while sum(s.days for s in stops) > room:
        longest = max(stops, key=lambda s: s.days)
        if longest.days == 1:
            break
        longest.days -= 1


async def propose_stops(llm: StopProposer, req: SuggestRequest) -> Proposal:
    if req.room() < 1:
        raise NoRoom(no_room_message(req))
    prompt = build_prompt(req)
    lo, hi = req.stop_range()
    error = ""
    for attempt in range(2):
        if attempt == 1:
            prompt += (
                f"\n\nYour previous answer was invalid ({error}). "
                f"Call {TOOL_NAME} again with {lo} to {hi} valid stops."
            )
        raw = await llm.propose(prompt)
        try:
            proposal = Proposal.model_validate(raw)
        except ValidationError as e:
            error = "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors())
            continue
        if lo <= len(proposal.stops) <= hi:
            fit_to_room(proposal.stops, req.room())
            return proposal
        error = f"{len(proposal.stops)} stops, needed {lo} to {hi}"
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
    existing = req.existing or []
    seen = {normalize(e.name) for e in existing}
    taken = [e.place for e in existing]
    limit = req.trip_days() * req.maxDriveHoursPerDay * MPH

    def reject(stop: ProposedStop, code: RejectCode, why: str) -> None:
        rejected.append(Rejected(**stop.model_dump(), code=code, why=why))

    for stop in proposal.stops:
        key = normalize(stop.name)
        if key in seen:
            reject(stop, "duplicate", f"{stop.name} is already on the trip.")
            continue
        seen.add(key)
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
        near = [*taken, *(a.place for a in accepted)]
        if any(road_miles(place, p) / ROAD_FACTOR < DUPLICATE_MILES for p in near):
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
