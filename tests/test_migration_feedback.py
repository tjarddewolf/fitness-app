"""Exercise the feedback migration against pre-migration table shapes."""
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.preferences import DEFAULT_PREFERRED_EXERCISE_NAMES
from scripts.migrate_feedback import migrate


OLD_SCHEMA = [
    "CREATE TABLE users (id CHAR(32) PRIMARY KEY, email VARCHAR(255))",
    "CREATE TABLE exercises (id CHAR(32) PRIMARY KEY, name VARCHAR(200) UNIQUE)",
    """CREATE TABLE daily_metrics (
        id CHAR(32) PRIMARY KEY,
        user_id CHAR(32) NOT NULL,
        date DATE NOT NULL
    )""",
    """CREATE TABLE workout_logs (
        id CHAR(32) PRIMARY KEY,
        user_id CHAR(32) NOT NULL,
        log_date DATE NOT NULL
    )""",
]


@pytest.mark.anyio
async def test_migration_backfills_retries_incomplete_defaults_and_preserves_empty(tmp_path):
    bind = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'old.db'}")
    user1 = uuid.uuid4()
    user2 = uuid.uuid4()
    metric = uuid.uuid4()
    exercise_ids = {name: uuid.uuid4() for name in DEFAULT_PREFERRED_EXERCISE_NAMES}
    matching_log = uuid.uuid4()
    unmatched_log = uuid.uuid4()

    try:
        async with bind.begin() as conn:
            for statement in OLD_SCHEMA:
                await conn.execute(text(statement))
            for user in (user1, user2):
                await conn.execute(
                    text("INSERT INTO users (id, email) VALUES (:id, :email)"),
                    {"id": user.hex, "email": f"{user.hex}@example.com"},
                )
            for name, exercise_id in exercise_ids.items():
                if name == "Pull-up":
                    continue  # Start with an incomplete default catalog.
                await conn.execute(
                    text("INSERT INTO exercises (id, name) VALUES (:id, :name)"),
                    {"id": exercise_id.hex, "name": name},
                )
            await conn.execute(
                text("INSERT INTO daily_metrics (id, user_id, date) VALUES (:id, :user_id, :day)"),
                {"id": metric.hex, "user_id": user1.hex, "day": "2026-12-29"},
            )
            for log_id, day in ((matching_log, "2026-12-29"), (unmatched_log, "2026-12-30")):
                await conn.execute(
                    text("INSERT INTO workout_logs (id, user_id, log_date) VALUES (:id, :user_id, :day)"),
                    {"id": log_id.hex, "user_id": user1.hex, "day": day},
                )

        first = await migrate(bind)
        assert first == {"linked_workout_rows": 1, "initialized_users": 0, "seeded_preferences": 0}

        async with bind.begin() as conn:
            rows = (
                await conn.execute(
                    text("SELECT id, daily_metric_id FROM workout_logs ORDER BY log_date")
                )
            ).all()
            assert rows[0][1].replace("-", "") == metric.hex
            assert rows[1][1] is None
            count = await conn.scalar(text("SELECT COUNT(*) FROM user_preferred_exercises"))
            assert count == 0
            missing_id = exercise_ids["Pull-up"]
            await conn.execute(
                text("INSERT INTO exercises (id, name) VALUES (:id, 'Pull-up')"),
                {"id": missing_id.hex},
            )

        second = await migrate(bind)
        assert second == {"linked_workout_rows": 0, "initialized_users": 2, "seeded_preferences": 10}
        async with bind.begin() as conn:
            counts = (
                await conn.execute(
                    text(
                        "SELECT user_id, COUNT(*) FROM user_preferred_exercises "
                        "GROUP BY user_id ORDER BY user_id"
                    )
                )
            ).all()
            assert [row[1] for row in counts] == [5, 5]

            # Simulate a user deliberately clearing all preferences after migration.
            await conn.execute(
                text("DELETE FROM user_preferred_exercises WHERE user_id = :user_id"),
                {"user_id": user1.hex},
            )

        third = await migrate(bind)
        assert third == {"linked_workout_rows": 0, "initialized_users": 0, "seeded_preferences": 0}
        async with bind.begin() as conn:
            counts = (
                await conn.execute(
                    text(
                        "SELECT user_id, COUNT(*) FROM user_preferred_exercises "
                        "GROUP BY user_id ORDER BY user_id"
                    )
                )
            ).all()
            assert len(counts) == 1
            assert counts[0][0].replace("-", "") == user2.hex
            assert counts[0][1] == 5
    finally:
        await bind.dispose()
