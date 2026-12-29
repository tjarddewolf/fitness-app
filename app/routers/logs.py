"""Personal workout log endpoints. Each user only ever sees/creates their own rows."""
import datetime
import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.daily_links import find_daily_metric
from app.database import get_db
from app.models import Exercise, User, WorkoutLog
from app.schemas import SetEntry, SummaryOut, WorkoutLogIn, WorkoutLogListOut, WorkoutLogOut
from app.security import get_current_user
from app.user_locks import lock_user_row

router = APIRouter(prefix="/api/logs", tags=["logs"])


def _to_out(row: WorkoutLog) -> WorkoutLogOut:
    sets = [SetEntry(**s) for s in json.loads(row.sets_json or "[]")]
    return WorkoutLogOut(
        id=row.id,
        exercise_id=row.exercise_id,
        exercise_name=row.exercise.name if row.exercise else "",
        log_date=row.log_date,
        daily_metric_id=row.daily_metric_id,
        sets=sets,
        notes=row.notes,
        volume_kg=row.volume_kg,
    )


@router.post("", response_model=WorkoutLogOut, status_code=status.HTTP_201_CREATED)
async def create_log(
    body: WorkoutLogIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    exercise = await db.get(Exercise, body.exercise_id)
    if exercise is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Unknown exercise_id")

    volume = sum(s.reps * s.weight_kg for s in body.sets)
    await lock_user_row(db, user.id)
    daily_metric = await find_daily_metric(db, user.id, body.log_date)
    log = WorkoutLog(
        user_id=user.id,
        exercise_id=body.exercise_id,
        log_date=body.log_date,
        daily_metric_id=daily_metric.id if daily_metric else None,
        notes=body.notes,
        sets_json=json.dumps([s.model_dump() for s in body.sets]),
        volume_kg=volume,
    )
    db.add(log)
    await db.commit()
    await db.refresh(log)
    return _to_out(log)


@router.get("", response_model=WorkoutLogListOut)
async def list_my_logs(
    from_date: datetime.date | None = Query(None),
    to_date: datetime.date | None = Query(None),
    exercise_id=None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(WorkoutLog).where(WorkoutLog.user_id == user.id)
    count_stmt = select(func.count(WorkoutLog.id)).where(WorkoutLog.user_id == user.id)

    filters = []
    if from_date:
        filters.append(WorkoutLog.log_date >= from_date)
    if to_date:
        filters.append(WorkoutLog.log_date <= to_date)
    if exercise_id:
        filters.append(WorkoutLog.exercise_id == exercise_id)
    for f in filters:
        stmt = stmt.where(f)
        count_stmt = count_stmt.where(f)

    total = (await db.execute(count_stmt)).scalar_one()
    rows = (
        await db.execute(stmt.order_by(WorkoutLog.log_date.desc()).offset(offset).limit(limit))
    ).scalars().unique().all()
    return WorkoutLogListOut(total=total, items=[_to_out(r) for r in rows])


@router.get("/last", response_model=WorkoutLogOut)
async def last_log_for_exercise(
    exercise_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Most recent log row for one exercise — prefill for the Log screen (DESIGN.md §4.1/§8)."""
    row = (
        await db.execute(
            select(WorkoutLog)
            .where(WorkoutLog.user_id == user.id, WorkoutLog.exercise_id == exercise_id)
            .order_by(WorkoutLog.log_date.desc(), WorkoutLog.created_at.desc())
            .limit(1)
        )
    ).scalars().first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No logs for this exercise")
    return _to_out(row)


@router.get("/summary", response_model=SummaryOut)
async def my_summary(
    user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    row = (
        await db.execute(
            select(
                func.count(WorkoutLog.id),
                func.coalesce(func.sum(WorkoutLog.volume_kg), 0.0),
                func.min(WorkoutLog.log_date),
                func.max(WorkoutLog.log_date),
            ).where(WorkoutLog.user_id == user.id)
        )
    ).one()
    return SummaryOut(
        total_sessions=row[0],
        total_volume_kg=float(row[1]),
        first_log_date=row[2],
        last_log_date=row[3],
    )


@router.delete("/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_log(
    log_id,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    log = await db.get(WorkoutLog, log_id)
    if log is None or log.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Log not found")
    await db.delete(log)
    await db.commit()
