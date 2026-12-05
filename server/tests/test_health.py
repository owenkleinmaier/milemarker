from fastapi.testclient import TestClient

from milemarker_server.main import app


def test_health():
    assert TestClient(app).get("/api/health").json() == {"status": "ok"}
