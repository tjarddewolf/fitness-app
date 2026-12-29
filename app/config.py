"""Application configuration, loaded from environment / .env."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://fitness:fitness@localhost:5432/fitness"
    jwt_secret: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    jwt_expires_minutes: int = 60 * 24 * 7  # 7 days
    app_env: str = "development"
    first_admin_email: str = "admin@example.com"

    # Registration is invite-only: new users can only register with a valid token.
    invite_token_ttl_hours: int = 72


@lru_cache
def get_settings() -> Settings:
    return Settings()
