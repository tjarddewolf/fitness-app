"""Pydantic request/response schemas (the contract your future frontend will use)."""
import datetime
import uuid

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
