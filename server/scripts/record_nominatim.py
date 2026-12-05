"""Record real Nominatim responses into tests/fixtures/nominatim.

Run once from server/: PYTHONPATH=. uv run python scripts/record_nominatim.py
"""

import json
import re
import time
from pathlib import Path

import httpx

from milemarker_server.config import load_settings
from milemarker_server.geocode import NOMINATIM_URL

US = [
    "Seattle",
    "Austin",
    "Olympic National Park, WA",
    "Mount Rainier National Park, WA",
    "Crater Lake National Park, OR",
    "Redwood National Park, CA",
    "Yosemite National Park, CA",
    "Acadia National Park, ME",
    "Crystal Dragon National Park, WY",
    "Banff National Park, MT",
]
ANYWHERE = ["Crystal Dragon National Park, WY", "Banff National Park, MT", "Banff National Park"]
OUT = Path(__file__).parent.parent / "tests" / "fixtures" / "nominatim"


def slug(query: str, us_only: bool) -> str:
    return ("us-" if us_only else "any-") + re.sub(r"[^a-z0-9]+", "-", query.lower()).strip("-")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    ua = load_settings().user_agent
    with httpx.Client(headers={"User-Agent": ua}, timeout=20) as client:
        for query, us_only in [(q, True) for q in US] + [(q, False) for q in ANYWHERE]:
            params = {"q": query, "format": "jsonv2", "addressdetails": "1", "limit": "5"}
            if us_only:
                params["countrycodes"] = "us"
            res = client.get(NOMINATIM_URL, params=params)
            res.raise_for_status()
            (OUT / f"{slug(query, us_only)}.json").write_text(json.dumps(res.json(), indent=1))
            print(query, us_only, len(res.json()))
            time.sleep(1.2)


if __name__ == "__main__":
    main()
