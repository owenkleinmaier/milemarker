from dataclasses import dataclass

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .cache import RateLimiter
from .config import load_settings
from .geocode import Geocoder
from .models import Place, UpstreamError
from .suggest import StopProposer, SuggestRequest, SuggestResult, check_stops, propose_stops


@dataclass
class Services:
    geocoder: Geocoder
    proposer: StopProposer | None = None


class BadRequest(Exception):
    pass


class NotConfigured(Exception):
    pass


def create_app(services: Services) -> FastAPI:
    app = FastAPI(title="milemarker")

    @app.exception_handler(UpstreamError)
    async def upstream(_: Request, e: UpstreamError) -> JSONResponse:
        return JSONResponse({"error": str(e)}, status_code=502)

    @app.exception_handler(BadRequest)
    async def bad_request(_: Request, e: BadRequest) -> JSONResponse:
        return JSONResponse({"error": str(e)}, status_code=400)

    @app.exception_handler(NotConfigured)
    async def not_configured(_: Request, e: NotConfigured) -> JSONResponse:
        return JSONResponse({"error": str(e)}, status_code=503)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, e: RequestValidationError) -> JSONResponse:
        first = e.errors()[0] if e.errors() else {}
        where = ".".join(str(x) for x in first.get("loc", []) if x != "body")
        return JSONResponse({"error": f"Bad request: {where} {first.get('msg', '')}"}, 400)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/geocode")
    async def geocode(q: str = "") -> dict[str, list[Place]]:
        if len(q.strip()) < 2:
            raise BadRequest("Type at least 2 characters to search.")
        return {"results": await services.geocoder.search(q)}

    @app.post("/api/suggest")
    async def suggest(req: SuggestRequest) -> SuggestResult:
        if services.proposer is None:
            raise NotConfigured("Suggest mode needs ANTHROPIC_API_KEY set in the server's .env.")
        proposal = await propose_stops(services.proposer, req)
        return await check_stops(proposal, req, services.geocoder)

    return app


def default_services() -> Services:
    from .llm import AnthropicProposer

    settings = load_settings()
    http = httpx.AsyncClient(timeout=20)
    return Services(
        geocoder=Geocoder(http, settings.user_agent, RateLimiter(1.0)),
        proposer=AnthropicProposer(settings.anthropic_api_key, settings.llm_model)
        if settings.anthropic_api_key
        else None,
    )


app = create_app(default_services())
