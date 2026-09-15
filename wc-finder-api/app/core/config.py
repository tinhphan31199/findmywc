from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql+psycopg2://wc:wc@localhost:5433/wcfinder"
    REDIS_URL: str = "redis://localhost:6380/0"
    JWT_SECRET: str = "change-me"
    JWT_ALG: str = "HS256"


def get_settings() -> Settings:
    return Settings()
