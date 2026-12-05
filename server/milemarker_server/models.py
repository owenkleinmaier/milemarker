from pydantic import BaseModel, Field


class UpstreamError(Exception):
    """An outside service failed; the message is safe to show the user."""


class Place(BaseModel):
    name: str
    lat: float
    lon: float
    state: str


class Point(BaseModel):
    lat: float
    lon: float


class PointsRequest(BaseModel):
    points: list[Point] = Field(min_length=2, max_length=60)
