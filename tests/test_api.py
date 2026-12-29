"""Smoke tests for the API.

Runs against SQLite by default (no Postgres needed in CI):
    DATABASE_URL=sqlite+aiosqlite:///./test.db pytest
"""
import pytest
from sqlalchemy import select

from app.database import SessionLocal
from app.models import User
from conftest import auth, make_exercise


@pytest.mark.anyio
async def test_health(client):
    r = await client.get("/health")
    assert r.status_code == 200


@pytest.mark.anyio
async def test_register_login_flow(client):
    from conftest import _invite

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


@pytest.mark.anyio
async def test_make_exercise_helper(client, user_token):
    ex_id = await make_exercise(client, user_token, "Back Squat")
    r = await client.get("/api/exercises", params={"q": "squat"}, headers=auth(user_token))
    assert r.json()["total"] == 1
    assert r.json()["items"][0]["id"] == ex_id
