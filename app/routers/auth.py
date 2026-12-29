"""Auth endpoints: invite-only registration, login, invite management."""
import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_db
from app.models import Exercise, InviteLink, User, UserPreferredExercise
from app.preferences import initialize_preferred_exercises, list_preferred_exercises
from app.user_locks import lock_user_row
from app.schemas import (
    ExerciseOut,
    InviteOut,
    LoginRequest,
    PasswordChangeIn,
    PreferredExercisesIn,
    RegisterRequest,
    SettingsIn,
    SettingsOut,
    TokenResponse,
    UserOut,
)
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    new_invite_token,
    require_admin,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    """Register via an invite token (the link you shared). One token = one account."""
    # Postgres row lock serializes concurrent attempts to consume the same invite.
    invite = (
        await db.execute(
            select(InviteLink).where(InviteLink.token == body.token).with_for_update()
        )
    ).scalar_one_or_none()

    now = datetime.datetime.now(datetime.timezone.utc)
    if invite is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Invalid or expired invite")
    expires_at = invite.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=datetime.timezone.utc)
    if invite.used_at is not None or expires_at < now:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Invalid or expired invite")

    user = User(
        email=body.email.lower(),
        display_name=body.display_name,
        hashed_password=hash_password(body.password),
        is_admin=False,
    )
    db.add(user)
    invite.used_at = now
    try:
        await db.flush()  # Assign the UUID before initializing related rows.
        await initialize_preferred_exercises(db, user)
        invite.used_by = user.id
        await db.commit()  # User, invite consumption, and defaults are atomic.
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail="Email already registered")

    return TokenResponse(
        access_token=create_access_token(user.id), user_id=user.id, display_name=user.display_name
    )


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    user = (
        await db.execute(select(User).where(User.email == body.email.lower()))
    ).scalar_one_or_none()
    if user is None or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    return TokenResponse(
        access_token=create_access_token(user.id), user_id=user.id, display_name=user.display_name
    )


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return user


@router.get("/me/settings", response_model=SettingsOut)
async def get_settings(user: User = Depends(get_current_user)):
    return SettingsOut(
        units=user.units, default_rest_s=user.default_rest_s, weekly_goal=user.weekly_goal
    )


@router.put("/me/settings", response_model=SettingsOut)
async def put_settings(
    body: SettingsIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user.units = body.units
    user.default_rest_s = body.default_rest_s
    user.weekly_goal = body.weekly_goal
    await db.commit()
    return SettingsOut(
        units=user.units, default_rest_s=user.default_rest_s, weekly_goal=user.weekly_goal
    )


@router.get("/me/preferred-exercises", response_model=list[ExerciseOut])
async def get_preferred_exercises(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not user.preferred_exercises_initialized:
        # Retry incomplete initialization once the catalog has been seeded.
        await initialize_preferred_exercises(db, user)
        await db.commit()
        if not user.preferred_exercises_initialized:
            raise HTTPException(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Default exercise catalog is incomplete; seed all five defaults and retry",
            )
    return await list_preferred_exercises(db, user.id)


@router.put("/me/preferred-exercises", response_model=list[ExerciseOut])
async def put_preferred_exercises(
    body: PreferredExercisesIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if len(set(body.exercise_ids)) != len(body.exercise_ids):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Duplicate exercise IDs")

    await lock_user_row(db, user.id)
    by_id: dict = {}
    if body.exercise_ids:
        result = await db.execute(select(Exercise).where(Exercise.id.in_(body.exercise_ids)))
        by_id = {exercise.id: exercise for exercise in result.scalars().all()}
        missing = [exercise_id for exercise_id in body.exercise_ids if exercise_id not in by_id]
        if missing:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND, detail=f"Unknown exercise_id {missing[0]}"
            )

    await db.execute(
        delete(UserPreferredExercise).where(UserPreferredExercise.user_id == user.id)
    )
    for position, exercise_id in enumerate(body.exercise_ids):
        db.add(
            UserPreferredExercise(
                user_id=user.id,
                exercise_id=exercise_id,
                position=position,
            )
        )
    user.preferred_exercises_initialized = True
    await db.commit()
    return await list_preferred_exercises(db, user.id)


@router.put("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: PasswordChangeIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not verify_password(body.current_password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    user.hashed_password = hash_password(body.new_password)
    await db.commit()


# --- Invite management: admin only ---


@router.post("/invites", response_model=InviteOut, status_code=status.HTTP_201_CREATED)
async def create_invite(
    ttl_hours: int | None = None,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    invite = InviteLink(
        token=new_invite_token(),
        created_by=admin.id,
        expires_at=datetime.datetime.now(datetime.timezone.utc)
        + datetime.timedelta(hours=ttl_hours or settings.invite_token_ttl_hours),
    )
    db.add(invite)
    await db.commit()
    await db.refresh(invite)
    return invite


@router.get("/invites", response_model=list[InviteOut])
async def list_invites(
    admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(InviteLink).order_by(InviteLink.expires_at.desc()))
    return result.scalars().all()
