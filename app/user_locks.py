"""Small transaction locks used to serialize related writes per user."""
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User


async def lock_user_row(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Lock the user row on Postgres; SQLite serializes writes at database level.

    Daily/workout linking and preference initialization read then write related
    rows. Taking this lock first prevents those sequences from interleaving and
    leaving stale NULL links or duplicate defaults. The lock releases on commit
    or rollback.
    """
    await db.execute(select(User.id).where(User.id == user_id).with_for_update())
