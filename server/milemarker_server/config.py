import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    anthropic_api_key: str
    eia_api_key: str
    llm_model: str
    user_agent: str
    osrm_url: str


def load_settings() -> Settings:
    return Settings(
        anthropic_api_key=os.environ.get("ANTHROPIC_API_KEY", ""),
        eia_api_key=os.environ.get("EIA_API_KEY", ""),
        llm_model=os.environ.get("LLM_MODEL", "claude-haiku-5-5"),
        user_agent=os.environ.get("NOMINATIM_USER_AGENT", "milemarker/0.1 (course project)"),
        osrm_url=os.environ.get("OSRM_URL", "https://router.project-osrm.org").rstrip("/"),
    )
