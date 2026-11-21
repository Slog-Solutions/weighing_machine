"""
Application Configuration Settings
Loads settings from environment variables or .env file with sensible defaults.
"""
from typing import List, Union
from pydantic import AnyHttpUrl, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "SmartScale Inventory Management System"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    # Security & JWT
    SECRET_KEY: str = "smartscale-insecure-secret-key-change-in-production-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 12  # 12 hours

    # Database
    # Default to PostgreSQL, with fallback to SQLite for local development or sandbox testing
    DATABASE_URL: str = "sqlite:///./smartscale.db"
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "smartscale_db"
    POSTGRES_PORT: int = 5432

    # Hardware Defaults
    SCALE_USE_MOCK: bool = False
    SCALE_DEFAULT_COM_PORT: str = "COM4"
    SCALE_DEFAULT_BAUDRATE: int = 9600
    SCALE_CAPACITY_G: float = 20000.0  # 20 kg
    SCALE_DIVISION_G: float = 1.0       # 1 gram
    SCALE_MIN_LOAD_G: float = 20.0      # 20 x division minimum load
    SCALE_STABILITY_TOLERANCE_G: float = 0.5
    SCALE_STABILITY_DURATION_MS: int = 800

    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://localhost:8000",
    ]

    model_config = SettingsConfigDict(
        case_sensitive=True,
        env_file=".env",
        extra="ignore"
    )


settings = Settings()
