"""FastAPI app factory."""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import models  # noqa: F401  (registers models)
from app.config import get_settings
from app.database import engine
from app.routers import auth, daily, exercises, export, logs, workouts

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # create_all only creates missing tables; existing DB upgrades use the
    # documented scripts/migrate_feedback.py path (see README).
    if settings.app_env == "development":
        async with engine.begin() as conn:
            await conn.run_sync(models.Base.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(
    title="Fitness Tracker API",
    version="0.1.0",
    lifespan=lifespan,
    # Frontend is served separately; allow its origin via env in production.
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # TODO: restrict to your frontend origin before going live
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth.router)
app.include_router(exercises.router)
app.include_router(logs.router)
app.include_router(workouts.router)
app.include_router(daily.router)
app.include_router(export.router)


@app.get("/health", tags=["meta"])
async def health():
    return {"status": "ok"}
