"""Shared pytest fixtures and helpers (SQLite via DATABASE_URL env)."""
import datetime
import os

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test.db")

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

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
                expires_at=datetime.datetime.now(datetime.timezone.utc)
                + datetime.timedelta(hours=1),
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


async def make_exercise(client, token, name="Bench Press"):
    """Create an exercise via the admin-only endpoint (promotes the fixture user)."""
    async with SessionLocal() as s:
        u = (await s.execute(select(User).where(User.email == "user@example.com"))).scalar_one()
        u.is_admin = True
        await s.commit()
    r = await client.post(
        "/api/exercises",
        json={"name": name, "muscle_group": "Chest"},
        headers=auth(token),
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]
