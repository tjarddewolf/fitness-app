"""Regression tests for daily links, workout deletion, and exercise preferences."""
import uuid

import pytest
from sqlalchemy import func, select

from app.database import SessionLocal
from app.models import DailyMetric, Exercise, InviteLink, User, UserPreferredExercise, WorkoutLog
from app.preferences import DEFAULT_PREFERRED_EXERCISE_NAMES, initialize_preferred_exercises
from conftest import _invite, auth, make_exercise


async def _register(client, invite_token: str, email: str) -> str:
    await _invite(invite_token)
    response = await client.post(
        "/api/auth/register",
        json={
            "token": invite_token,
            "email": email,
            "display_name": email.split("@")[0],
            "password": "averylongpassword",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["access_token"]


def _workout_payload(exercise_ids: list[str], day: str) -> dict:
    return {
        "name": "Test workout",
        "log_date": day,
        "exercises": [
            {
                "exercise_id": exercise_id,
                "sets": [{"set": 1, "reps": 5, "weight_kg": 50.0}],
            }
            for exercise_id in exercise_ids
        ],
    }


@pytest.mark.anyio
async def test_daily_workout_links_in_either_order_and_legacy_logs(client, user_token):
    ex1 = await make_exercise(client, user_token, "Bench Press")
    ex2 = await make_exercise(client, user_token, "Back Squat")

    # Workout first: initially unlinked, then backfilled by the daily upsert.
    response = await client.post(
        "/api/workouts",
        json=_workout_payload([ex1, ex2], "2026-12-29"),
        headers=auth(user_token),
    )
    assert response.status_code == 201, response.text
    workout = response.json()
    assert workout["daily_metric_id"] is None

    response = await client.put(
        "/api/daily/2026-12-29", json={"bodyweight_kg": 82.5}, headers=auth(user_token)
    )
    assert response.status_code == 200, response.text
    async with SessionLocal() as session:
        metric = (
            await session.execute(
                select(DailyMetric).where(DailyMetric.date == "2026-12-29")
            )
        ).scalar_one()
        rows = (
            await session.execute(
                select(WorkoutLog).where(WorkoutLog.session_id == uuid.UUID(workout["id"]))
            )
        ).scalars().all()
        assert len(rows) == 2
        assert {row.daily_metric_id for row in rows} == {metric.id}
        metric_id = metric.id

    response = await client.get("/api/workouts", headers=auth(user_token))
    item = next(item for item in response.json()["items"] if item["id"] == workout["id"])
    assert item["daily_metric_id"] == str(metric_id)

    # Daily first: new sessions and legacy standalone logs link immediately.
    await client.put("/api/daily/2026-12-30", json={"sleep_h": 8}, headers=auth(user_token))
    async with SessionLocal() as session:
        second_metric = (
            await session.execute(
                select(DailyMetric).where(DailyMetric.date == "2026-12-30")
            )
        ).scalar_one()
        second_metric_id = second_metric.id

    response = await client.post(
        "/api/workouts",
        json=_workout_payload([ex1], "2026-12-30"),
        headers=auth(user_token),
    )
    assert response.status_code == 201, response.text
    assert response.json()["daily_metric_id"] == str(second_metric_id)

    response = await client.post(
        "/api/logs",
        json={
            "exercise_id": ex2,
            "log_date": "2026-12-30",
            "sets": [{"set": 1, "reps": 3, "weight_kg": 60.0}],
        },
        headers=auth(user_token),
    )
    assert response.status_code == 201, response.text
    assert response.json()["daily_metric_id"] == str(second_metric_id)


@pytest.mark.anyio
async def test_delete_workout_session_legacy_and_user_isolation(client, user_token):
    ex1 = await make_exercise(client, user_token, "Bench Press")
    ex2 = await make_exercise(client, user_token, "Back Squat")
    response = await client.post(
        "/api/workouts",
        json=_workout_payload([ex1, ex2], "2026-12-29"),
        headers=auth(user_token),
    )
    workout_id = response.json()["id"]
    other_token = await _register(client, "otherdelete", "other-delete@example.com")

    response = await client.delete(f"/api/workouts/{workout_id}", headers=auth(other_token))
    assert response.status_code == 404
    response = await client.get("/api/workouts", headers=auth(user_token))
    assert response.json()["total"] == 1

    response = await client.delete(f"/api/workouts/{workout_id}", headers=auth(user_token))
    assert response.status_code == 204
    assert response.content == b""
    response = await client.get("/api/workouts", headers=auth(user_token))
    assert response.json()["total"] == 0
    async with SessionLocal() as session:
        remaining = await session.scalar(
            select(func.count())
            .select_from(WorkoutLog)
            .where(WorkoutLog.session_id == uuid.UUID(workout_id))
        )
        assert remaining == 0

    # A pre-session row is grouped under its own row id and can be deleted the same way.
    response = await client.post(
        "/api/logs",
        json={"exercise_id": ex1, "log_date": "2026-12-28", "sets": []},
        headers=auth(user_token),
    )
    legacy_id = response.json()["id"]
    response = await client.get("/api/workouts", headers=auth(user_token))
    assert [item["id"] for item in response.json()["items"]] == [legacy_id]
    response = await client.delete(f"/api/workouts/{legacy_id}", headers=auth(user_token))
    assert response.status_code == 204

    response = await client.delete(f"/api/workouts/{uuid.uuid4()}", headers=auth(user_token))
    assert response.status_code == 404


@pytest.mark.anyio
async def test_registration_defaults_and_intentional_empty_preferences(client):
    async with SessionLocal() as session:
        for name in DEFAULT_PREFERRED_EXERCISE_NAMES:
            session.add(Exercise(name=name))
        await session.commit()

    token = await _register(client, "prefdefaults", "pref-defaults@example.com")
    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(token))
    assert response.status_code == 200, response.text
    assert [item["name"] for item in response.json()] == list(DEFAULT_PREFERRED_EXERCISE_NAMES)
    ids = [item["id"] for item in response.json()]

    response = await client.put(
        "/api/auth/me/preferred-exercises",
        json={"exercise_ids": [ids[4], ids[1]]},
        headers=auth(token),
    )
    assert [item["name"] for item in response.json()] == [
        "Bulgarian split squat",
        "Back squat",
    ]

    response = await client.put(
        "/api/auth/me/preferred-exercises", json={"exercise_ids": []}, headers=auth(token)
    )
    assert response.status_code == 200
    assert response.json() == []

    # Initialization is one-time: neither helper calls nor later GETs restore defaults.
    async with SessionLocal() as session:
        user = (
            await session.execute(select(User).where(User.email == "pref-defaults@example.com"))
        ).scalar_one()
        assert await initialize_preferred_exercises(session, user) is False
        await session.commit()
        count = await session.scalar(
            select(func.count())
            .select_from(UserPreferredExercise)
            .where(UserPreferredExercise.user_id == user.id)
        )
        assert count == 0
    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(token))
    assert response.json() == []


@pytest.mark.anyio
async def test_preferences_order_validation_and_user_isolation(client, user_token):
    ex1 = await make_exercise(client, user_token, "Bench Press")
    ex2 = await make_exercise(client, user_token, "Back Squat")
    response = await client.put(
        "/api/auth/me/preferred-exercises",
        json={"exercise_ids": [ex2, ex1]},
        headers=auth(user_token),
    )
    assert response.status_code == 200, response.text
    assert [item["id"] for item in response.json()] == [ex2, ex1]

    response = await client.put(
        "/api/auth/me/preferred-exercises",
        json={"exercise_ids": [ex1, ex1]},
        headers=auth(user_token),
    )
    assert response.status_code == 400
    response = await client.put(
        "/api/auth/me/preferred-exercises",
        json={"exercise_ids": [str(uuid.uuid4())]},
        headers=auth(user_token),
    )
    assert response.status_code == 404

    other_token = await _register(client, "otherprefs", "other-prefs@example.com")
    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(other_token))
    assert response.status_code == 503  # Incomplete defaults are pending, not an empty-ready list.
    response = await client.put(
        "/api/auth/me/preferred-exercises",
        json={"exercise_ids": []},
        headers=auth(other_token),
    )
    assert response.status_code == 200
    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(other_token))
    assert response.json() == []
    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(user_token))
    assert [item["id"] for item in response.json()] == [ex2, ex1]


@pytest.mark.anyio
async def test_registration_rolls_back_user_and_invite_if_initialization_fails(
    client, monkeypatch
):
    await _invite("rollbacktoken")

    async def fail_initialization(db, user):
        raise RuntimeError("initialization failed")

    monkeypatch.setattr("app.routers.auth.initialize_preferred_exercises", fail_initialization)
    with pytest.raises(RuntimeError, match="initialization failed"):
        await client.post(
            "/api/auth/register",
            json={
                "token": "rollbacktoken",
                "email": "rollback@example.com",
                "display_name": "Rollback",
                "password": "averylongpassword",
            },
        )

    async with SessionLocal() as session:
        user = (
            await session.execute(select(User).where(User.email == "rollback@example.com"))
        ).scalar_one_or_none()
        assert user is None
        invite = (
            await session.execute(select(InviteLink).where(InviteLink.token == "rollbacktoken"))
        ).scalar_one()
        assert invite.used_at is None
        assert invite.used_by is None


@pytest.mark.anyio
async def test_incomplete_default_catalog_remains_retryable(client):
    async with SessionLocal() as session:
        for name in DEFAULT_PREFERRED_EXERCISE_NAMES:
            if name != "Pull-up":
                session.add(Exercise(name=name))
        await session.commit()

    token = await _register(client, "partialcatalog", "partial-catalog@example.com")
    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(token))
    assert response.status_code == 503
    assert "incomplete" in response.json()["detail"]
    async with SessionLocal() as session:
        user = (
            await session.execute(
                select(User).where(User.email == "partial-catalog@example.com")
            )
        ).scalar_one()
        assert user.preferred_exercises_initialized is False
        session.add(Exercise(name="Pull-up"))
        await session.commit()

    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(token))
    assert [item["name"] for item in response.json()] == list(DEFAULT_PREFERRED_EXERCISE_NAMES)
    async with SessionLocal() as session:
        user = (
            await session.execute(
                select(User).where(User.email == "partial-catalog@example.com")
            )
        ).scalar_one()
        assert user.preferred_exercises_initialized is True


@pytest.mark.anyio
async def test_preferred_exercises_accepts_15_and_rejects_16_without_changes(client, user_token):
    exercise_ids = [
        await make_exercise(client, user_token, f"Limit exercise {index}")
        for index in range(16)
    ]
    response = await client.put(
        "/api/auth/me/preferred-exercises",
        json={"exercise_ids": exercise_ids[:15]},
        headers=auth(user_token),
    )
    assert response.status_code == 200, response.text
    assert len(response.json()) == 15

    response = await client.put(
        "/api/auth/me/preferred-exercises",
        json={"exercise_ids": exercise_ids},
        headers=auth(user_token),
    )
    assert response.status_code == 422

    response = await client.get("/api/auth/me/preferred-exercises", headers=auth(user_token))
    assert [item["id"] for item in response.json()] == exercise_ids[:15]
