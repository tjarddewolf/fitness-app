"""SQLAlchemy models, aligned with the original spreadsheet:

- exercises     <- the "Exercise library" tab (name, explanation, body part, equipment, type, level)
- users         <- accounts created via invite links
- workout_logs  <- the "Log" / "Lift C" tabs, one row per user/exercise/date
"""
import datetime
import uuid

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    false,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


def _uuid_pk():
    return uuid.uuid4()


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid_pk)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Settings (DESIGN.md §4.5/§6)
    units: Mapped[str] = mapped_column(String(3), default="kg", nullable=False)
    default_rest_s: Mapped[int] = mapped_column(Integer, default=90, nullable=False)
    weekly_goal: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    # Set once defaults have been initialized; an intentional empty list stays empty.
    preferred_exercises_initialized: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    logs: Mapped[list["WorkoutLog"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class InviteLink(Base):
    """Admin-generated one-time registration tokens.

    The link you share is: {frontend_base}/register/{token}
    """

    __tablename__ = "invite_links"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid_pk)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id"), nullable=True
    )
    expires_at: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    used_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"), nullable=True)


class Exercise(Base):
    """The shared catalog of exercises with descriptions (from the Exercise library tab)."""

    __tablename__ = "exercises"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid_pk)
    name: Mapped[str] = mapped_column(String(200), nullable=False, unique=True)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    muscle_group: Mapped[str] = mapped_column(String(80), index=True, nullable=True)  # Body part
    equipment: Mapped[str] = mapped_column(String(80), index=True, nullable=True)
    type: Mapped[str] = mapped_column(String(80), index=True, nullable=True)  # Strength, Stretching, Cardio...
    level: Mapped[str] = mapped_column(String(80), nullable=True)  # Beginner, Intermediate, Advanced
    created_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class WorkoutLog(Base):
    """A user's personal log entry for one performed exercise on one date.

    Mirrors a row of the "Log" tab. Sets are stored as JSON in `sets_json`:
      [{"set": 1, "reps": 8, "weight_kg": 60.0, "rir": 2}, ...]
    """

    __tablename__ = "workout_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid_pk)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    exercise_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("exercises.id"), nullable=False)
    log_date: Mapped[datetime.date] = mapped_column(Date, nullable=False)
    # Explicit same-day check-in link. NULL means no check-in exists for this user/date.
    daily_metric_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("daily_metrics.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    sets_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # JSON string
    volume_kg: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    # Workout-session fields (DESIGN.md §6/§8): rows of one workout share session_id.
    # Legacy rows (pre-session) have session_id NULL and stand alone as single-exercise workouts.
    session_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True, index=True)
    workout_name: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    started_at: Mapped[datetime.datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_s: Mapped[int | None] = mapped_column(Integer, nullable=True)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)  # exercise order
    session_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    user: Mapped[User] = relationship(back_populates="logs")
    exercise: Mapped[Exercise] = relationship(lazy="joined")
    daily_metric: Mapped["DailyMetric | None"] = relationship(back_populates="workout_logs")

    __table_args__ = (
        Index("ix_logs_user_date", "user_id", "log_date"),
    )


class DailyMetric(Base):
    """One daily check-in per user per date (DESIGN.md §4.3/§6)."""

    __tablename__ = "daily_metrics"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid_pk)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    date: Mapped[datetime.date] = mapped_column(Date, nullable=False)
    bodyweight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    sleep_h: Mapped[float | None] = mapped_column(Float, nullable=True)
    calories: Mapped[int | None] = mapped_column(Integer, nullable=True)
    protein_g: Mapped[int | None] = mapped_column(Integer, nullable=True)
    recovery: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1-5
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    user: Mapped[User] = relationship()
    workout_logs: Mapped[list["WorkoutLog"]] = relationship(back_populates="daily_metric")

    __table_args__ = (
        UniqueConstraint("user_id", "date", name="uq_daily_user_date"),
        Index("ix_daily_user_date", "user_id", "date"),
    )


class UserPreferredExercise(Base):
    """One user's ordered exercise shortcuts; composite PK prevents duplicates."""

    __tablename__ = "user_preferred_exercises"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    exercise_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("exercises.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    exercise: Mapped[Exercise] = relationship(lazy="joined")

    __table_args__ = (
        UniqueConstraint("user_id", "position", name="uq_preferred_user_position"),
    )
