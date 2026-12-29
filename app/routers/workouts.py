"""Workout-session endpoints: save/list whole workouts (multiple exercises).

One workout = N workout_logs rows sharing a session_id (DESIGN.md §6/§8).
The older per-exercise POST/GET /api/logs endpoints remain for compatibility.
"""
import datetime
import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.daily_links import find_daily_metric
from app.database import get_db
from app.models import Exercise, User, WorkoutLog
from app.user_locks import lock_user_row
from app.schemas import (
    ExerciseOut,
    SetEntry,
    WorkoutExerciseOut,
    WorkoutIn,
    WorkoutListOut,
    WorkoutOut,
)
from app.security import get_current_user

router = APIRouter(prefix="/api/workouts", tags=["workouts"])


def _sets(row: WorkoutLog) -> list[SetEntry]:
    return [SetEntry(**s) for s in json.loads(row.sets_json or "[]")]


def _exercise_out(row: WorkoutLog) -> WorkoutExerciseOut:
    return WorkoutExerciseOut(
        id=row.id,
        exercise=ExerciseOut.model_validate(row.exercise),
        position=row.position,
        sets=_sets(row),
        notes=row.notes,
        volume_kg=row.volume_kg,
    )


def _group(rows: list[WorkoutLog]) -> list[WorkoutOut]:
    """Group log rows into workout sessions (newest first, exercises by position)."""
    groups: dict[uuid.UUID, list[WorkoutLog]] = {}
    order: list[uuid.UUID] = []
    for row in rows:
        key = row.session_id or row.id  # legacy rows without a session stand alone
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(row)
    workouts = []
    for key in order:
        rows_in = sorted(groups[key], key=lambda r: (r.position, r.created_at))
        first = rows_in[0]
        workouts.append(
            WorkoutOut(
                id=key,
                name=first.workout_name or "Workout",
                log_date=first.log_date,
                daily_metric_id=first.daily_metric_id,
                started_at=first.started_at,
                duration_s=first.duration_s,
                notes=first.session_notes,
                exercises=[_exercise_out(r) for r in rows_in],
            )
        )
    return workouts


@router.post("", response_model=WorkoutOut, status_code=status.HTTP_201_CREATED)
async def create_workout(
    body: WorkoutIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not body.exercises:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Workout has no exercises")
    session_id = uuid.uuid4()
    await lock_user_row(db, user.id)
    daily_metric = await find_daily_metric(db, user.id, body.log_date)
    for position, ex in enumerate(body.exercises):
        exercise = await db.get(Exercise, ex.exercise_id)
        if exercise is None:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, detail=f"Unknown exercise_id {ex.exercise_id}"
            )
        volume = sum(s.reps * s.weight_kg for s in ex.sets)
        db.add(
            WorkoutLog(
                user_id=user.id,
                exercise_id=ex.exercise_id,
                log_date=body.log_date,
                daily_metric_id=daily_metric.id if daily_metric else None,
                notes=ex.notes,
                sets_json=json.dumps([s.model_dump() for s in ex.sets]),
                volume_kg=volume,
                session_id=session_id,
                workout_name=body.name,
                started_at=body.started_at,
                duration_s=body.duration_s,
                position=position,
                session_notes=body.notes,
            )
        )
    await db.commit()
    # Re-query so the joined exercise relationship is loaded for the response.
    rows = (
        await db.execute(
            select(WorkoutLog)
            .where(WorkoutLog.session_id == session_id)
            .order_by(WorkoutLog.position)
        )
    ).scalars().unique().all()
    return _group(list(rows))[0]


@router.get("", response_model=WorkoutListOut)
async def list_workouts(
    from_date: datetime.date | None = Query(None),
    to_date: datetime.date | None = Query(None),
    limit: int = Query(100, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(WorkoutLog).where(WorkoutLog.user_id == user.id)
    if from_date:
        stmt = stmt.where(WorkoutLog.log_date >= from_date)
    if to_date:
        stmt = stmt.where(WorkoutLog.log_date <= to_date)
    stmt = stmt.order_by(
        WorkoutLog.log_date.desc(), WorkoutLog.position.asc(), WorkoutLog.created_at.asc()
    )
    rows = (await db.execute(stmt)).scalars().unique().all()
    # Personal-scale data: group in Python, then apply the session limit.
    workouts = _group(list(rows))
    return WorkoutListOut(total=len(workouts), items=workouts[:limit])


@router.delete("/{workout_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_workout(
    workout_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a whole session, or one legacy row when session_id is NULL."""
    ownership = and_(
        WorkoutLog.user_id == user.id,
        or_(
            WorkoutLog.session_id == workout_id,
            and_(WorkoutLog.session_id.is_(None), WorkoutLog.id == workout_id),
        ),
    )
    ids = (await db.execute(select(WorkoutLog.id).where(ownership))).scalars().all()
    if not ids:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Workout not found")
    await db.execute(delete(WorkoutLog).where(WorkoutLog.id.in_(ids)))
    await db.commit()
