"""CSV export: one stream with workout rows and daily check-in rows (DESIGN.md §4.5/§8).

Columns match the frontend's combined export schema:
type,date,workout,exercise,set,reps,weight_kg,rir,rest,bodyweight_kg,sleep_h,calories,protein_g,recovery,notes
"""
import csv
import datetime
import io
import json
from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import DailyMetric, User, WorkoutLog
from app.security import get_current_user

router = APIRouter(prefix="/api/export", tags=["export"])

HEADER = [
    "type",
    "date",
    "workout",
    "exercise",
    "set",
    "reps",
    "weight_kg",
    "rir",
    "rest",
    "bodyweight_kg",
    "sleep_h",
    "calories",
    "protein_g",
    "recovery",
    "notes",
]


@router.get("")
async def export_csv(
    scope: Literal["range", "all"] = "range",
    from_date: datetime.date | None = Query(None, alias="from"),
    to_date: datetime.date | None = Query(None, alias="to"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if scope == "range":
        # Default range: last 3 months (DESIGN.md §4.5).
        to_date = to_date or datetime.date.today()
        from_date = from_date or (to_date - datetime.timedelta(days=90))

    logs_stmt = select(WorkoutLog).where(WorkoutLog.user_id == user.id)
    daily_stmt = select(DailyMetric).where(DailyMetric.user_id == user.id)
    if scope == "range":
        logs_stmt = logs_stmt.where(
            WorkoutLog.log_date >= from_date, WorkoutLog.log_date <= to_date
        )
        daily_stmt = daily_stmt.where(DailyMetric.date >= from_date, DailyMetric.date <= to_date)

    logs = (
        await db.execute(logs_stmt.order_by(WorkoutLog.log_date, WorkoutLog.position))
    ).scalars().unique().all()
    daily = (await db.execute(daily_stmt.order_by(DailyMetric.date))).scalars().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(HEADER)
    for row in logs:
        sets = json.loads(row.sets_json or "[]")
        for i, s in enumerate(sets, start=1):
            # csv.writer renders None as an empty cell.
            writer.writerow(
                [
                    "workout",
                    row.log_date.isoformat(),
                    row.workout_name or "Workout",
                    row.exercise.name if row.exercise else "",
                    i,
                    s.get("reps", 0),
                    s.get("weight_kg", 0),
                    s.get("rir"),
                    s.get("rest_s"),
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                ]
            )
    for m in daily:
        writer.writerow(
            [
                "daily",
                m.date.isoformat(),
                "",
                "",
                "",
                "",
                "",
                "",
                "",
                m.bodyweight_kg,
                m.sleep_h,
                m.calories,
                m.protein_g,
                m.recovery,
                m.notes,
            ]
        )

    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="fitboii-export.csv"'},
    )
