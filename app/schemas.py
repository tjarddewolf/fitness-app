"""Pydantic request/response schemas (the contract your future frontend will use)."""
import datetime
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

# --- Auth ---


class RegisterRequest(BaseModel):
    token: str
    email: EmailStr
    display_name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=10, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: uuid.UUID
    display_name: str


class InviteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    token: str
    expires_at: datetime.datetime
    used_at: datetime.datetime | None = None


class UserOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    display_name: str
    is_admin: bool


# --- Exercises ---


class ExerciseIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    muscle_group: str | None = None
    equipment: str | None = None
    type: str | None = None
    level: str | None = None


class ExerciseOut(ExerciseIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID


class ExerciseListOut(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[ExerciseOut]


# --- Workout logs ---


class SetEntry(BaseModel):
    set: int
    reps: int
    weight_kg: float = 0.0
    rir: int | None = None  # reps in reserve, as in your spreadsheet
    rest_s: int | None = None  # rest seconds, as tracked by the frontend


class WorkoutLogIn(BaseModel):
    exercise_id: uuid.UUID
    log_date: datetime.date
    sets: list[SetEntry] = []
    notes: str = ""


class WorkoutLogOut(BaseModel):
    id: uuid.UUID
    exercise_id: uuid.UUID
    exercise_name: str
    log_date: datetime.date
    daily_metric_id: uuid.UUID | None = None
    sets: list[SetEntry]
    notes: str
    volume_kg: float


class WorkoutLogListOut(BaseModel):
    total: int
    items: list[WorkoutLogOut]


class SummaryOut(BaseModel):
    total_sessions: int
    total_volume_kg: float
    first_log_date: datetime.date | None
    last_log_date: datetime.date | None


# --- Settings / password (DESIGN.md §4.5/§8) ---


class SettingsIn(BaseModel):
    units: Literal["kg", "lbs"] = "kg"
    default_rest_s: int = Field(default=90, ge=0, le=3600)
    weekly_goal: int = Field(default=3, ge=1, le=14)


class SettingsOut(SettingsIn):
    pass


MAX_PREFERRED_EXERCISES = 15


class PreferredExercisesIn(BaseModel):
    """Complete ordered replacement; an empty list intentionally clears preferences."""

    exercise_ids: list[uuid.UUID] = Field(
        default_factory=list, max_length=MAX_PREFERRED_EXERCISES
    )


class PasswordChangeIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=10, max_length=128)


# --- Daily check-ins (DESIGN.md §4.3/§6/§8) ---


class DailyMetricIn(BaseModel):
    bodyweight_kg: float | None = Field(default=None, ge=0)
    sleep_h: float | None = Field(default=None, ge=0, le=24)
    calories: int | None = Field(default=None, ge=0)
    protein_g: int | None = Field(default=None, ge=0)
    recovery: int | None = Field(default=None, ge=1, le=5)
    notes: str = ""


class DailyMetricOut(DailyMetricIn):
    date: datetime.date


# --- Workout sessions (DESIGN.md §6/§8): one workout = N log rows sharing session_id ---


class WorkoutExerciseIn(BaseModel):
    exercise_id: uuid.UUID
    sets: list[SetEntry] = []
    notes: str = ""


class WorkoutIn(BaseModel):
    name: str = Field(default="", max_length=200)
    log_date: datetime.date
    started_at: datetime.datetime | None = None
    duration_s: int | None = Field(default=None, ge=0)
    notes: str = ""
    exercises: list[WorkoutExerciseIn] = []


class WorkoutExerciseOut(BaseModel):
    id: uuid.UUID
    exercise: ExerciseOut
    position: int
    sets: list[SetEntry]
    notes: str
    volume_kg: float


class WorkoutOut(BaseModel):
    id: uuid.UUID  # session_id, or the row id for a legacy standalone log
    name: str
    log_date: datetime.date
    daily_metric_id: uuid.UUID | None = None
    started_at: datetime.datetime | None
    duration_s: int | None
    notes: str  # session notes
    exercises: list[WorkoutExerciseOut]


class WorkoutListOut(BaseModel):
    total: int
    items: list[WorkoutOut]
