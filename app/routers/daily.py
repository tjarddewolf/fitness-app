"""Daily check-in endpoints: one entry per user per date (DESIGN.md §4.3/§6/§8)."""
import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.daily_links import find_daily_metric, link_daily_metric_to_workouts
from app.database import get_db
from app.models import DailyMetric, User
from app.schemas import DailyMetricIn, DailyMetricOut
from app.security import get_current_user
from app.user_locks import lock_user_row

router = APIRouter(prefix="/api/daily", tags=["daily"])


def _to_out(row: DailyMetric) -> DailyMetricOut:
    return DailyMetricOut(
        date=row.date,
        bodyweight_kg=row.bodyweight_kg,
        sleep_h=row.sleep_h,
        calories=row.calories,
        protein_g=row.protein_g,
        recovery=row.recovery,
        notes=row.notes,
    )


async def _find(user_id, day: datetime.date, db: AsyncSession) -> DailyMetric | None:
    return await find_daily_metric(db, user_id, day)


@router.get("", response_model=list[DailyMetricOut])
async def list_daily(
    from_date: datetime.date | None = Query(None),
    to_date: datetime.date | None = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(DailyMetric).where(DailyMetric.user_id == user.id)
    if from_date:
        stmt = stmt.where(DailyMetric.date >= from_date)
    if to_date:
        stmt = stmt.where(DailyMetric.date <= to_date)
    rows = (await db.execute(stmt.order_by(DailyMetric.date))).scalars().all()
    return [_to_out(r) for r in rows]


@router.get("/{day}", response_model=DailyMetricOut)
async def get_daily(
    day: datetime.date,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _find(user.id, day, db)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No check-in for this date")
    return _to_out(row)


@router.put("/{day}", response_model=DailyMetricOut)
async def upsert_daily(
    day: datetime.date,
    body: DailyMetricIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await lock_user_row(db, user.id)
    row = await _find(user.id, day, db)
    if row is None:
        row = DailyMetric(user_id=user.id, date=day)
        db.add(row)
    row.bodyweight_kg = body.bodyweight_kg
    row.sleep_h = body.sleep_h
    row.calories = body.calories
    row.protein_g = body.protein_g
    row.recovery = body.recovery
    row.notes = body.notes
    await db.flush()  # Assigns the id for a newly created check-in.
    await link_daily_metric_to_workouts(db, row)
    await db.commit()
    await db.refresh(row)
    return _to_out(row)
