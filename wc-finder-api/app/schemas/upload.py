from typing import Literal
from pydantic import BaseModel

ContentType = Literal["image/jpeg", "image/png", "image/webp"]

class PresignRequest(BaseModel):
    content_type: ContentType

class PhotoCreate(BaseModel):
    url: str
