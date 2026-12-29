"""Daily metrics, settings, and password endpoints (DESIGN.md §4.5/§8)."""
import pytest
from conftest import auth


@pytest.mark.anyio
async def test_daily_upsert_and_list(client, user_token):
    r = await client.put(
        "/api/daily/2026-12-29",
        json={
            "bodyweight_kg": 82.5,
            "sleep_h": 7.5,
            "calories": 2200,
            "protein_g": 180,
            "recovery": 2,
            "notes": "good day",
        },
        headers=auth(user_token),
    )
    assert r.status_code == 200, r.text
    assert r.json()["date"] == "2026-12-29"
    assert r.json()["bodyweight_kg"] == 82.5

    # Upsert on the same date updates rather than duplicating (fields are replaced).
    r = await client.put(
        "/api/daily/2026-12-29",
        json={"bodyweight_kg": 82.0, "recovery": 3},
        headers=auth(user_token),
    )
    assert r.status_code == 200
    assert r.json()["bodyweight_kg"] == 82.0
    assert r.json()["sleep_h"] is None

    r = await client.get("/api/daily/2026-12-29", headers=auth(user_token))
    assert r.status_code == 200
    assert r.json()["recovery"] == 3

    r = await client.get("/api/daily", headers=auth(user_token))
    assert len(r.json()) == 1

    r = await client.get("/api/daily/2026-12-28", headers=auth(user_token))
    assert r.status_code == 404


@pytest.mark.anyio
async def test_daily_validation_and_range(client, user_token):
    r = await client.put(
        "/api/daily/2026-12-29", json={"recovery": 9}, headers=auth(user_token)
    )
    assert r.status_code == 422

    await client.put(
        "/api/daily/2026-12-01", json={"bodyweight_kg": 83.0}, headers=auth(user_token)
    )
    await client.put(
        "/api/daily/2026-12-29", json={"bodyweight_kg": 82.0}, headers=auth(user_token)
    )
    r = await client.get(
        "/api/daily", params={"from_date": "2026-12-15"}, headers=auth(user_token)
    )
    assert [d["date"] for d in r.json()] == ["2026-12-29"]


@pytest.mark.anyio
async def test_daily_requires_auth(client):
    r = await client.get("/api/daily")
    assert r.status_code == 401


@pytest.mark.anyio
async def test_settings_defaults_and_update(client, user_token):
    r = await client.get("/api/auth/me/settings", headers=auth(user_token))
    assert r.status_code == 200
    assert r.json() == {"units": "kg", "default_rest_s": 90, "weekly_goal": 3}

    r = await client.put(
        "/api/auth/me/settings",
        json={"units": "lbs", "default_rest_s": 120, "weekly_goal": 4},
        headers=auth(user_token),
    )
    assert r.status_code == 200
    assert r.json()["units"] == "lbs"

    r = await client.get("/api/auth/me/settings", headers=auth(user_token))
    assert r.json()["default_rest_s"] == 120
    assert r.json()["weekly_goal"] == 4

    r = await client.put(
        "/api/auth/me/settings", json={"units": "stone"}, headers=auth(user_token)
    )
    assert r.status_code == 422


@pytest.mark.anyio
async def test_change_password(client, user_token):
    r = await client.put(
        "/api/auth/me/password",
        json={"current_password": "wrongwrong", "new_password": "newpassword123"},
        headers=auth(user_token),
    )
    assert r.status_code == 400

    r = await client.put(
        "/api/auth/me/password",
        json={"current_password": "averylongpassword", "new_password": "short"},
        headers=auth(user_token),
    )
    assert r.status_code == 422

    r = await client.put(
        "/api/auth/me/password",
        json={"current_password": "averylongpassword", "new_password": "newpassword123"},
        headers=auth(user_token),
    )
    assert r.status_code == 204

    r = await client.post(
        "/api/auth/login", json={"email": "user@example.com", "password": "newpassword123"}
    )
    assert r.status_code == 200
