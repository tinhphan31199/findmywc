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
    S3_ENDPOINT: str ="http://localhost:9000"
    S3_BUCKET: str = "wc-finder"
    S3_ACCESS_KEY: str ="minio"
    S3_SECRET_KEY: str ="minio12345"
    S3_PUBLIC_URL: str ="http://localhost:9000"
    GEMINI_API_KEY: str = "AIzaSyCyLgaJpy5jAUfuSBgcHeTvtg0vEwWN0Pg"
    GEMINI_MODEL: str = "gemini-2.5-flash"
    # Danh sách model dự phòng, cách nhau bằng dấu phẩy. VD: "gemini-2.0-flash,gemini-1.5-flash"
    GEMINI_FALLBACK_MODELS: str = "gemini-2.5-flash-lite,gemini-3.0-flash,gemini-3.1-flash-lite,gemini-3.5-flash,gemini-3.5-flash-lite,gemini-3.6-flash,gemini-3.7-flash,gemini-3.8-flash"


def get_settings() -> Settings:
    return Settings()
