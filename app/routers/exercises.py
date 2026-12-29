"""Exercise catalog endpoints: paginated list, search, detail."""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Exercise, User
from app.schemas import ExerciseIn, ExerciseListOut, ExerciseOut
from app.security import get_current_user, require_admin

router = APIRouter(prefix="/api/exercises", tags=["exercises"])


@router.get("", response_model=ExerciseListOut)
async def list_exercises(
    q: str | None = Query(None, description="Case-insensitive search on name"),
    muscle_group: str | None = None,
    equipment: str | None = None,
    type: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Exercise)
    count_stmt = select(func.count(Exercise.id))

    filters = []
    if q:
        filters.append(Exercise.name.ilike(f"%{q}%"))
    if muscle_group:
        filters.append(Exercise.muscle_group == muscle_group)
    if equipment:
        filters.append(Exercise.equipment == equipment)
    if type:
        filters.append(Exercise.type == type)
    if filters:
        cond = or_(*filters)
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = (await db.execute(count_stmt)).scalar_one()
    rows = (
        await db.execute(
            stmt.order_by(Exercise.name).offset((page - 1) * page_size).limit(page_size)
        )
    ).scalars().all()

    return ExerciseListOut(
        total=total, page=page, page_size=page_size, items=[ExerciseOut.model_validate(r) for r in rows]
    )


@router.get("/{exercise_id}", response_model=ExerciseOut)
async def get_exercise(
    exercise_id, db: AsyncSession = Depends(get_db), _: User = Depends(get_current_user)
):
    exercise = await db.get(Exercise, exercise_id)
    if exercise is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Exercise not found")
    return exercise


@router.post("", response_model=ExerciseOut, status_code=status.HTTP_201_CREATED)
async def create_exercise(
    body: ExerciseIn,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Admins can add exercises to the shared catalog."""
    exercise = Exercise(**body.model_dump(), created_by=admin.id)
    db.add(exercise)
    await db.commit()
    await db.refresh(exercise)
    return exercise
