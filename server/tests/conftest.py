import json
import re
from pathlib import Path
from typing import Any

import httpx
import pytest

FIXTURES = Path(__file__).parent / "fixtures"


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0
        self.sleeps: list[float] = []

    def __call__(self) -> float:
        return self.now

    async def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


class Recorded:
    """Serves recorded upstream responses by URL; counts calls."""

    def __init__(self) -> None:
        self.calls: list[httpx.Request] = []
        self.fail_hosts: set[str] = set()

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request)
        if request.url.host in self.fail_hosts:
            return httpx.Response(503, text="down")
        if request.url.host == "nominatim.openstreetmap.org":
            q = request.url.params["q"]
            prefix = "us-" if request.url.params.get("countrycodes") == "us" else "any-"
            path = FIXTURES / "nominatim" / f"{prefix}{slug(q)}.json"
            body: Any = json.loads(path.read_text()) if path.exists() else []
            return httpx.Response(200, json=body)
        for path in (FIXTURES / "upstream").glob("*.json"):
            rec = json.loads(path.read_text())
            if rec["match"] in str(request.url):
                return httpx.Response(200, json=rec["body"])
        return httpx.Response(404, json={"error": f"no fixture for {request.url}"})


@pytest.fixture
def recorded() -> Recorded:
    return Recorded()


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def http(recorded: Recorded) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(recorded))
