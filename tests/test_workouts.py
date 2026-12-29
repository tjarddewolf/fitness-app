"""Workout-session endpoints + prefill (DESIGN.md §6/§8)."""
import uuid

import pytest
from conftest import auth, make_exercise


@pytest.mark.anyio
async def test_workout_session_roundtrip(client, user_token):
    ex1 = await make_exercise(client, user_token, "Bench Press")
    ex2 = await make_exercise(client, user_token, "Back Squat")
    r = await client.post(
        "/api/workouts",
        json={
            "name": "Push day",
            "log_date": "2026-12-29",
            "started_at": "2026-12-29T10:00:00Z",
            "duration_s": 3600,
            "notes": "felt strong",
            "exercises": [
                {
                    "exercise_id": ex1,
                    "sets": [{"set": 1, "reps": 8, "weight_kg": 60.0, "rir": 2, "rest_s": 90}],
                },
                {"exercise_id": ex2, "sets": [{"set": 1, "reps": 5, "weight_kg": 100.0}]},
            ],
        },
        headers=auth(user_token),
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["name"] == "Push day"
    assert body["notes"] == "felt strong"
    assert body["duration_s"] == 3600
    assert [e["exercise"]["name"] for e in body["exercises"]] == ["Bench Press", "Back Squat"]
    assert [e["position"] for e in body["exercises"]] == [0, 1]
    assert body["exercises"][0]["sets"][0]["rest_s"] == 90
    assert body["exercises"][0]["volume_kg"] == pytest.approx(480.0)

    r = await client.get("/api/workouts", headers=auth(user_token))
    assert r.status_code == 200
    assert r.json()["total"] == 1
    item = r.json()["items"][0]
    assert item["id"] == body["id"]
    assert len(item["exercises"]) == 2

    # date filters
    r = await client.get("/api/workouts", params={"from_date": "2026-12-30"}, headers=auth(user_token))
    assert r.json()["total"] == 0
    r = await client.get("/api/workouts", params={"to_date": "2026-12-28"}, headers=auth(user_token))
    assert r.json()["total"] == 0


@pytest.mark.anyio
async def test_workout_unknown_exercise(client, user_token):
    r = await client.post(
        "/api/workouts",
        json={
            "log_date": "2026-12-29",
            "exercises": [{"exercise_id": str(uuid.uuid4()), "sets": []}],
        },
        headers=auth(user_token),
    )
    assert r.status_code == 404


@pytest.mark.anyio
async def test_workout_requires_exercises(client, user_token):
    r = await client.post(
        "/api/workouts",
        json={"log_date": "2026-12-29", "exercises": []},
        headers=auth(user_token),
    )
    assert r.status_code == 400


@pytest.mark.anyio
async def test_workouts_are_per_user(client, user_token):
    r = await client.get("/api/workouts")
    assert r.status_code == 401


@pytest.mark.anyio
async def test_logs_last_prefill(client, user_token):
    ex = await make_exercise(client, user_token)
    for day, reps, kg in [("2026-12-20", 8, 60.0), ("2026-12-27", 6, 70.0)]:
        r = await client.post(
            "/api/logs",
            json={
                "exercise_id": ex,
                "log_date": day,
                "sets": [{"set": 1, "reps": reps, "weight_kg": kg}],
            },
            headers=auth(user_token),
        )
        assert r.status_code == 201

    r = await client.get("/api/logs/last", params={"exercise_id": ex}, headers=auth(user_token))
    assert r.status_code == 200
    assert r.json()["log_date"] == "2026-12-27"
    assert r.json()["sets"][0]["reps"] == 6
    assert r.json()["sets"][0]["weight_kg"] == 70.0

    r = await client.get(
        "/api/logs/last", params={"exercise_id": str(uuid.uuid4())}, headers=auth(user_token)
    )
    assert r.status_code == 404
