"""Ordered per-user exercise shortcuts and one-time default initialization."""
import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Exercise, User, UserPreferredExercise
from app.user_locks import lock_user_row

DEFAULT_PREFERRED_EXERCISE_NAMES = (
    "Romanian deadlift",
    "Back squat",
    "Pull-up",
    "Bench press",
    "Bulgarian split squat",
)


async def initialize_preferred_exercises(db: AsyncSession, user: User) -> bool:
    """Initialize complete defaults once; leave incomplete catalogs retryable.

    Returns True when this call marks the user initialized. An intentional empty
    list is already marked initialized by PUT and is never overwritten here.
    """
    await lock_user_row(db, user.id)
    await db.refresh(user)  # Re-check after waiting for any concurrent initializer.
    if user.preferred_exercises_initialized:
        return False

    existing = await db.scalar(
        select(func.count())
        .select_from(UserPreferredExercise)
        .where(UserPreferredExercise.user_id == user.id)
    )
    if existing:
        # Preserve custom rows from any earlier initialization path.
        user.preferred_exercises_initialized = True
        await db.flush()
        return True

    result = await db.execute(
        select(Exercise).where(Exercise.name.in_(DEFAULT_PREFERRED_EXERCISE_NAMES))
    )
    by_name = {exercise.name: exercise for exercise in result.scalars().all()}
    if any(name not in by_name for name in DEFAULT_PREFERRED_EXERCISE_NAMES):
        return False

    for position, name in enumerate(DEFAULT_PREFERRED_EXERCISE_NAMES):
        db.add(
            UserPreferredExercise(
                user_id=user.id,
                exercise_id=by_name[name].id,
                position=position,
            )
        )
    user.preferred_exercises_initialized = True
    await db.flush()
    return True


async def list_preferred_exercises(db: AsyncSession, user_id: uuid.UUID) -> list[Exercise]:
    rows = (
        (
            await db.execute(
                select(UserPreferredExercise)
                .where(UserPreferredExercise.user_id == user_id)
                .order_by(UserPreferredExercise.position)
            )
        )
        .scalars()
        .unique()
        .all()
    )
    return [row.exercise for row in rows]
