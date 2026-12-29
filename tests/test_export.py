"""CSV export endpoint (DESIGN.md §4.5/§8)."""
import datetime

import pytest
from conftest import auth, make_exercise

HEADER = "type,date,workout,exercise,set,reps,weight_kg,rir,rest,bodyweight_kg,sleep_h,calories,protein_g,recovery,notes"


@pytest.mark.anyio
async def test_export_all(client, user_token):
    ex = await make_exercise(client, user_token, "Bench Press")
    r = await client.post(
        "/api/workouts",
        json={
            "name": "Push day",
            "log_date": "2026-12-29",
            "exercises": [
                {
                    "exercise_id": ex,
                    "sets": [{"set": 1, "reps": 8, "weight_kg": 60.0, "rir": 2, "rest_s": 90}],
                }
            ],
        },
        headers=auth(user_token),
    )
    assert r.status_code == 201, r.text
    await client.put(
        "/api/daily/2026-12-29",
        json={"bodyweight_kg": 82.5, "recovery": 2, "notes": "good"},
        headers=auth(user_token),
    )

    r = await client.get("/api/export", params={"scope": "all"}, headers=auth(user_token))
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    lines = r.text.strip().splitlines()
    assert lines[0] == HEADER
    assert any(
        line.startswith("workout,2026-12-29,Push day,Bench Press,1,8,60.0,2,90") for line in lines
    )
    assert any(line.startswith("daily,2026-12-29") and "82.5" in line for line in lines)


@pytest.mark.anyio
async def test_export_range_filters(client, user_token):
    ex = await make_exercise(client, user_token, "Bench Press")
    today = datetime.date.today()
    recent = (today - datetime.timedelta(days=5)).isoformat()
    old = (today - datetime.timedelta(days=200)).isoformat()
    for day in [old, recent]:
        r = await client.post(
            "/api/workouts",
            json={
                "name": "W",
                "log_date": day,
                "exercises": [
                    {"exercise_id": ex, "sets": [{"set": 1, "reps": 5, "weight_kg": 50.0}]}
                ],
            },
            headers=auth(user_token),
        )
        assert r.status_code == 201, r.text

    # Explicit range keeps only the recent row.
    r = await client.get(
        "/api/export",
        params={"scope": "range", "from": (today - datetime.timedelta(days=30)).isoformat(), "to": today.isoformat()},
        headers=auth(user_token),
    )
    assert r.status_code == 200
    assert recent in r.text
    assert old not in r.text

    # Default range (last 90 days) also excludes the 200-day-old row.
    r = await client.get("/api/export", params={"scope": "range"}, headers=auth(user_token))
    assert recent in r.text
    assert old not in r.text


@pytest.mark.anyio
async def test_export_requires_auth(client):
    r = await client.get("/api/export")
    assert r.status_code == 401
