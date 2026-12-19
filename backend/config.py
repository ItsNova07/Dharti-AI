from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).parent / ".env", extra="ignore"
    )

    database_url: str
    supabase_url: str = ""
    supabase_service_role_key: str = ""
    frontend_origin: str = "http://localhost:5173"
    manager_discount_limit_paise: int = 50_000
    # Off unless asked for, so a deployment that forgets it stays locked.
    demo_mode: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
