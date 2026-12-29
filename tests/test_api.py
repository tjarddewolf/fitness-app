"""Smoke tests for the API.

Runs against SQLite by default (no Postgres needed in CI):
    DATABASE_URL=sqlite+aiosqlite:///./test.db pytest
"""
import datetime
import os

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test.db")

import pytest
from httpx import ASGITransport, AsyncClient

from app.database import SessionLocal, engine
from app.main import app
from app.models import Base, InviteLink, User


@pytest.fixture
async def client():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _invite(token: str):
    async with SessionLocal() as s:
        s.add(
            InviteLink(
                token=token,
                expires_at=datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=1),
            )
        )
        await s.commit()


@pytest.fixture
async def user_token(client):
    await _invite("testtoken123")
    r = await client.post(
        "/api/auth/register",
        json={
            "token": "testtoken123",
            "email": "user@example.com",
            "display_name": "User One",
            "password": "averylongpassword",
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["access_token"]


def auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.anyio
async def test_health(client):
    r = await client.get("/health")
    assert r.status_code == 200


@pytest.mark.anyio
async def test_register_login_flow(client):
    await _invite("flowtok")
    r = await client.post(
        "/api/auth/register",
        json={
            "token": "flowtok",
            "email": "a@example.com",
            "display_name": "A",
            "password": "averylongpassword",
        },
    )
    assert r.status_code == 201
    r = await client.post(
        "/api/auth/login", json={"email": "a@example.com", "password": "averylongpassword"}
    )
    assert r.status_code == 200
    assert r.json()["access_token"]


@pytest.mark.anyio
async def test_exercise_and_log_flow(client, user_token):
    from sqlalchemy import select

    async with SessionLocal() as s:
        u = (await s.execute(select(User).where(User.email == "user@example.com"))).scalar_one()
        u.is_admin = True
        await s.commit()

    r = await client.post(
        "/api/exercises",
        json={
            "name": "Bench Press",
            "description": "Barbell bench press",
            "muscle_group": "Chest",
            "equipment": "Barbell",
            "type": "Strength",
            "level": "Intermediate",
        },
        headers=auth(user_token),
    )
    assert r.status_code == 201, r.text
    ex_id = r.json()["id"]

    r = await client.get("/api/exercises", params={"q": "bench", "type": "Strength"}, headers=auth(user_token))
    assert r.json()["total"] == 1

    r = await client.post(
        "/api/logs",
        json={
            "exercise_id": ex_id,
            "log_date": "2026-12-29",
            "sets": [{"set": 1, "reps": 8, "weight_kg": 60.0, "rir": 2}],
            "notes": "felt strong",
        },
        headers=auth(user_token),
    )
    assert r.status_code == 201, r.text
    assert r.json()["volume_kg"] == pytest.approx(480.0)
    assert r.json()["sets"][0]["rir"] == 2

    r = await client.get("/api/logs/summary", headers=auth(user_token))
    assert r.json()["total_volume_kg"] == pytest.approx(480.0)


@pytest.mark.anyio
async def test_logs_are_per_user(client, user_token):
    r = await client.get("/api/logs", headers=auth(user_token))
    assert r.json()["total"] == 0
    r = await client.get("/api/logs")
    assert r.status_code == 401
