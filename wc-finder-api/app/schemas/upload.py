from typing import Literal
from pydantic import BaseModel, Field, HttpUrl

ContentType = Literal["image/jpeg", "image/png", "image/webp"]

class PresignRequest(BaseModel):
    content_type: ContentType

class PhotoCreate(BaseModel):
    url: HttpUrl = Field(max_length=2000)
