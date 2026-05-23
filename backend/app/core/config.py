"""
Configuración central de la aplicación.
Lee variables de entorno desde .env usando pydantic-settings.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Variables de entorno requeridas por la aplicación."""

    # Base de datos
    database_url: str

    # JWT — lógica de validación exclusivamente en core/security.py
    jwt_secret_key: str
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60

    # Redis
    redis_url: str = "redis://redis:6379/0"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
    )


# Instancia singleton importada por el resto de la app
settings = Settings()
