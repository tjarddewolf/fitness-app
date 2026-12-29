"""Maintenance for the explicit daily_metrics ↔ workout_logs relationship."""
import datetime
import uuid

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DailyMetric, WorkoutLog


async def find_daily_metric(
    db: AsyncSession, user_id: uuid.UUID, day: datetime.date
) -> DailyMetric | None:
    return (
        await db.execute(
            select(DailyMetric).where(DailyMetric.user_id == user_id, DailyMetric.date == day)
        )
    ).scalar_one_or_none()


async def link_daily_metric_to_workouts(db: AsyncSession, metric: DailyMetric) -> int:
    """Link every same-user/same-day row, including legacy standalone logs."""
    result = await db.execute(
        update(WorkoutLog)
        .where(WorkoutLog.user_id == metric.user_id, WorkoutLog.log_date == metric.date)
        .values(daily_metric_id=metric.id)
    )
    return result.rowcount or 0
