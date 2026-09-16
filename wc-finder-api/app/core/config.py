from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+psycopg2://wc:wc@localhost:5433/wcfinder"
    REDIS_URL: str = "redis://localhost:6380/0"
    JWT_SECRET: str = "change-me"
    JWT_ALG: str = "HS256"
    GOOGLE_CLIENT_IDS: str = ""
    GOOGLE_CLIENT_SECRET_FILE: str | None = None
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USER: str | None = None
    SMTP_PASS: str | None = None
    SMTP_FROM: str | None = None
    S3_ENDPOINT: str | None = None
    S3_BUCKET: str = "wc-finder"
    S3_ACCESS_KEY: str | None = None
    S3_SECRET_KEY: str | None = None
    S3_PUBLIC_URL: str | None = None


def get_settings() -> Settings:
    return Settings()
