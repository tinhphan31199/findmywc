import json
from typing import Any

from pydantic import BaseModel, Field, field_validator

# context chỉ để kèm ngữ cảnh nhỏ (màn hình, mã lỗi...), không nhận blob lớn.
MAX_CONTEXT_KEYS = 10
MAX_CONTEXT_CHARS = 1000


class ClientErrorReport(BaseModel):
    kind: str = Field(default="unknown", max_length=80)
    message: str = Field(min_length=1, max_length=500)
    stack: str | None = Field(default=None, max_length=4000)
    platform: str | None = Field(default=None, max_length=40)
    app_version: str | None = Field(default=None, max_length=40)
    context: dict[str, Any] | None = None

    @field_validator("context")
    @classmethod
    def _small_context(cls, v):
        if v is None:
            return None
        if len(v) > MAX_CONTEXT_KEYS:
            raise ValueError(f"context quá lớn (tối đa {MAX_CONTEXT_KEYS} khóa)")
        try:
            encoded = json.dumps(v, ensure_ascii=False, default=str)
        except (TypeError, ValueError):
            raise ValueError("context không hợp lệ")
        if len(encoded) > MAX_CONTEXT_CHARS:
            raise ValueError(f"context quá lớn (tối đa {MAX_CONTEXT_CHARS} ký tự)")
        return v
