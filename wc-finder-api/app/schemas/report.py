from typing import Literal
from pydantic import BaseModel, Field

ReportType = Literal["CLOSED", "WRONG_LOCATION", "WRONG_INFORMATION", "NO_TOILET",
                     "DIRTY", "NOT_ACCESSIBLE", "DUPLICATE", "OTHER"]

class ReportCreate(BaseModel):
    type: ReportType
    comment: str | None = Field(default=None, max_length=2000)
