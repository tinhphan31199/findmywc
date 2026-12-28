from pydantic import BaseModel, Field, field_validator


class AffiliateEventRequest(BaseModel):
    source: str | None = Field(default=None, max_length=60)

    model_config = {"extra": "forbid"}

    @field_validator("source")
    @classmethod
    def _source_trim(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None
