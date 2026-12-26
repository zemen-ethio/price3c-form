from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator
from typing import List


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "sandbox"
    database_url: str = "postgresql+psycopg://uaeprice:uaeprice_dev_password_change_me@db:5432/uaeprice"

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, v: str) -> str:
        # Render/Heroku-style URLs -> SQLAlchemy psycopg v3 driver.
        if v.startswith("postgres://"):
            return "postgresql+psycopg://" + v[len("postgres://"):]
        if v.startswith("postgresql://") and "+" not in v.split("://", 1)[0]:
            return "postgresql+psycopg://" + v[len("postgresql://"):]
        return v
    redis_url: str = "redis://redis:6379/0"
    secret_key: str = "dev-secret-key-change-me-32chars-minimum!!"
    admin_bootstrap_email: str = "admin@localhost.test"
    admin_bootstrap_password: str = "Admin123!ChangeMe"
    public_base_url: str = "http://localhost"
    cors_origins: str = "http://localhost,http://localhost:3000"
    payment_link_url: str = "https://pay.resonwave.com/placeholder"
    payment_bank_info: str = "Bank transfer details TBD"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "noreply@localhost.test"
    email_enabled: bool = False
    upload_max_bytes: int = 10 * 1024 * 1024
    upload_max_rows: int = 100000
    raw_upload_retention_hours: int = 0
    trusted_proxy_ips: str = "172.16.0.0/12,127.0.0.1"
    turnstile_secret: str = ""
    turnstile_enabled: bool = True

    @field_validator("secret_key")
    @classmethod
    def validate_secret(cls, v: str) -> str:
        bad = {"", "change-me", "changeme", "secret", "default"}
        if len(v) < 24 or v.strip().lower() in bad or "change_this" in v.lower():
            raise ValueError("SECRET_KEY is missing/weak/default")
        return v

    @field_validator("admin_bootstrap_password")
    @classmethod
    def validate_admin_pw(cls, v: str) -> str:
        if len(v) < 10 or v.lower() in {"admin", "password", "changeme"}:
            raise ValueError("ADMIN_BOOTSTRAP_PASSWORD is too weak/default")
        return v

    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
