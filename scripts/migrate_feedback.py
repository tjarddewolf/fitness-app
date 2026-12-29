"""Non-destructive, idempotent migration for daily links and exercise preferences.

Run from the repository root with the same DATABASE_URL as the app:
    python scripts/migrate_feedback.py
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func, inspect, insert, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from app.database import engine
from app.models import Base, Exercise, User, UserPreferredExercise, WorkoutLog
from app.preferences import DEFAULT_PREFERRED_EXERCISE_NAMES


def _has_column(sync_conn, table: str, column: str) -> bool:
    return column in {item["name"] for item in inspect(sync_conn).get_columns(table)}


async def migrate(bind: AsyncEngine) -> dict[str, int]:
    async with bind.begin() as conn:
        # Creates missing tables only; existing tables are altered explicitly below.
        await conn.run_sync(Base.metadata.create_all)

        if not await conn.run_sync(_has_column, "workout_logs", "daily_metric_id"):
            column_type = WorkoutLog.__table__.c.daily_metric_id.type.compile(
                dialect=conn.dialect
            )
            await conn.execute(
                text(
                    f"ALTER TABLE workout_logs ADD COLUMN daily_metric_id {column_type} "
                    "REFERENCES daily_metrics(id) ON DELETE SET NULL"
                )
            )
        await conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_workout_logs_daily_metric_id "
                "ON workout_logs (daily_metric_id)"
            )
        )

        if not await conn.run_sync(_has_column, "users", "preferred_exercises_initialized"):
            column_type = User.__table__.c.preferred_exercises_initialized.type.compile(
                dialect=conn.dialect
            )
            default = "FALSE" if conn.dialect.name == "postgresql" else "0"
            await conn.execute(
                text(
                    f"ALTER TABLE users ADD COLUMN preferred_exercises_initialized "
                    f"{column_type} NOT NULL DEFAULT {default}"
                )
            )

        linked = await conn.execute(
            text(
                """
                UPDATE workout_logs AS wl
                SET daily_metric_id = (
                    SELECT dm.id FROM daily_metrics AS dm
                    WHERE dm.user_id = wl.user_id AND dm.date = wl.log_date
                )
                WHERE wl.daily_metric_id IS NULL
                  AND EXISTS (
                    SELECT 1 FROM daily_metrics AS dm
                    WHERE dm.user_id = wl.user_id AND dm.date = wl.log_date
                  )
                """
            )
        )

        exercise_rows = (
            await conn.execute(
                select(Exercise.id, Exercise.name).where(
                    Exercise.name.in_(DEFAULT_PREFERRED_EXERCISE_NAMES)
                )
            )
        ).all()
        exercise_by_name = {name: exercise_id for exercise_id, name in exercise_rows}
        defaults_complete = all(
            name in exercise_by_name for name in DEFAULT_PREFERRED_EXERCISE_NAMES
        )
        users = (await conn.execute(select(User.id, User.preferred_exercises_initialized))).all()
        initialized = 0
        seeded = 0
        for user_id, already_initialized in users:
            if already_initialized:
                continue
            existing = await conn.scalar(
                select(func.count())
                .select_from(UserPreferredExercise)
                .where(UserPreferredExercise.user_id == user_id)
            )
            if not existing and not defaults_complete:
                continue  # Leave pending so a later run can initialize complete defaults.
            if not existing:
                for position, name in enumerate(DEFAULT_PREFERRED_EXERCISE_NAMES):
                    await conn.execute(
                        insert(UserPreferredExercise).values(
                            user_id=user_id,
                            exercise_id=exercise_by_name[name],
                            position=position,
                        )
                    )
                    seeded += 1
            await conn.execute(
                update(User)
                .where(User.id == user_id)
                .values(preferred_exercises_initialized=True)
            )
            initialized += 1

        return {
            "linked_workout_rows": linked.rowcount or 0,
            "initialized_users": initialized,
            "seeded_preferences": seeded,
        }


async def main() -> None:
    report = await migrate(engine)
    print(
        "Migration complete: "
        f"{report['linked_workout_rows']} workout rows linked, "
        f"{report['initialized_users']} users initialized, "
        f"{report['seeded_preferences']} default preferences inserted."
    )
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
