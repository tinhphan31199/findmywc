import ipaddress
from functools import lru_cache
from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Mặc định dev: tin proxy loopback/private (cloudflared/nginx/docker gateway).
# Production bắt buộc khai báo tường minh hoặc opt-out bằng TRUSTED_PROXY_OPT_OUT.
DEFAULT_TRUSTED_PROXY_IPS = (
    "127.0.0.1/8,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
)
TRUSTED_PROXY_OPT_OUT = "none"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ENVIRONMENT: str = "development"
    # Chỉ dùng khi chạy tay `osm_import` CLI (startup không còn gọi OSM).
    SEED_OSM_BBOX: str = ""
    # Lọc theo tên, cách nhau dấu phẩy, không dấu cũng khớp; rỗng = cả 34.
    SEED_OSM_PROVINCES: str = ""
    DATABASE_URL: str = "postgresql+psycopg2://wc:wc@localhost:5433/wcfinder"
    REDIS_URL: str = "redis://localhost:6380/0"
    # P0: không hardcode secret. Dev dùng giá trị mặc định yếu,
    # production bắt buộc set env (validate ở main lifespan).
    JWT_SECRET: str = "dev-only-change-me"
    JWT_ALG: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    CORS_ORIGINS: str = ""
    GOOGLE_CLIENT_IDS: str = ""
    GOOGLE_CLIENT_SECRET_FILE: str | None = None
    # Goong REST API v2: autocomplete/detail địa chỉ + ETA lái xe ước tính.
    # Thiếu key -> các endpoint /places, /route trả 503.
    GOONG_API_KEY: str | None = None
    SMTP_HOST: str | None = None
    SMTP_PORT: int = 587
    SMTP_USER: str | None = None
    SMTP_PASS: str | None = None
    SMTP_FROM: str | None = None
    # S3 / AWS S3-compatible (Neon, MinIO...). Nhận cả tên chuẩn AWS_*.
    # Ưu tiên AWS_* trước; empty string trong env coi như chưa set.
    S3_ENDPOINT: str = Field(
        default="http://localhost:9000",
        validation_alias=AliasChoices("AWS_ENDPOINT_URL_S3", "AWS_ENDPOINT_URL", "S3_ENDPOINT"),
    )
    S3_BUCKET: str = Field(
        default="wc-finder",
        validation_alias=AliasChoices("AWS_S3_BUCKET", "S3_BUCKET"),
    )
    S3_ACCESS_KEY: str = Field(
        default="minio",
        validation_alias=AliasChoices("AWS_ACCESS_KEY_ID", "S3_ACCESS_KEY"),
    )
    # Giá trị mặc định chỉ dùng cho MinIO local (docker-compose).
    # Production bắt buộc override bằng secret thật.
    S3_SECRET_KEY: str = Field(
        default="minio12345",
        validation_alias=AliasChoices("AWS_SECRET_ACCESS_KEY", "S3_SECRET_KEY"),
    )
    S3_REGION: str = Field(
        default="",
        validation_alias=AliasChoices("AWS_REGION", "AWS_DEFAULT_REGION", "S3_REGION"),
    )
    S3_PUBLIC_URL: str = Field(
        default="http://localhost:9000",
        validation_alias=AliasChoices("AWS_S3_PUBLIC_URL", "S3_PUBLIC_URL"),
    )
    GEMINI_API_KEY: str | None = None
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    # Elasticsearch (Aiven...) cho tìm kiếm text toilet. Không set URL ->
    # toàn bộ tích hợp ES no-op, search tự fallback PostGIS/ILIKE.
    ELASTICSEARCH_URL: str | None = None
    # Mặc định tắt sync index lúc startup; bật true nếu muốn tự đồng bộ nền.
    ELASTICSEARCH_SYNC_ON_STARTUP: bool = False
    ELASTICSEARCH_USERNAME: str | None = None
    ELASTICSEARCH_PASSWORD: str | None = None
    # Aiven dùng CA riêng: tắt verify (true -> false) hoặc trỏ file CA
    # (ELASTICSEARCH_CA_CERT) nếu server có mount.
    ELASTICSEARCH_VERIFY: bool = True
    ELASTICSEARCH_CA_CERT: str | None = None
    # Danh sách model dự phòng, cách nhau bằng dấu phẩy. Chỉ dùng model có thật trên API v1beta.
    GEMINI_FALLBACK_MODELS: str = "gemini-3.5-flash-lite,gemini-3.5-flash,gemini-3.1-flash-lite,gemini-3.6-flash,gemini-3.8-flash"
    # Timeout mỗi lần gọi 1 model / tổng thời gian xoay vòng fallback (giây).
    # Trước đây SDK không có timeout + thử lần lượt cả chục model -> request
    # có thể treo hàng phút và giữ threadpool.
    GEMINI_TIMEOUT_SECONDS: float = 20.0
    GEMINI_TOTAL_TIMEOUT_SECONDS: float = 45.0
    # Auto-describe chạy nền khi mở chi tiết WC: ngân sách ngắn để mobile
    # (timeout 15s) luôn nhận phản hồi thay vì chờ fallback nhiều model.
    GEMINI_DESCRIBE_TOTAL_TIMEOUT_SECONDS: float = 12.0
    # Rate limit chỉ tin header CF-Connecting-IP / X-Forwarded-For khi peer
    # kết nối trực tiếp nằm trong các dải proxy này (loopback + private cho
    # cloudflared/nginx/docker gateway). Rỗng = không tin header nào.
    TRUSTED_PROXY_IPS: str = DEFAULT_TRUSTED_PROXY_IPS
    # Token bí mật cho nhóm endpoint quản trị /api/v1/admin (header
    # X-Admin-Token). Rỗng = tắt nhóm endpoint admin (trả 404).
    ADMIN_TOKEN: str = ""
    # Bucket S3 public-read? Mặc định false (private): ảnh chỉ xem qua API
    # /api/v1/photos/view. Bật true chỉ khi thật sự cần CDN trực tiếp.
    S3_PUBLIC_READ: bool = False
    # Origin (scheme://host[:port]) được phép truyền ?asset_base=... khi
    # production. Rỗng = chỉ chấp nhận asset_base cùng origin với request.
    ASSET_BASE_ALLOWLIST: str = ""

    @field_validator("JWT_SECRET", "S3_SECRET_KEY", "GEMINI_API_KEY", "GOONG_API_KEY",
                     "ELASTICSEARCH_URL", "ELASTICSEARCH_USERNAME",
                     "ELASTICSEARCH_PASSWORD", "ELASTICSEARCH_CA_CERT", mode="before")
    @classmethod
    def _empty_to_none(cls, v):
        # Cho phép set rỗng trong env mẫu mà không thành secret thật.
        if v == "":
            return None
        return v

    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.CORS_ORIGINS.split(",") if o.strip()]

    def asset_base_allowlist(self) -> list[str]:
        return [
            o.strip().rstrip("/").lower()
            for o in self.ASSET_BASE_ALLOWLIST.split(",")
            if o.strip()
        ]

    def is_production(self) -> bool:
        return (self.ENVIRONMENT or "").strip().lower() in ("prod", "production")


@lru_cache
def get_settings() -> Settings:
    return Settings()


def validate_production_settings(s: Settings | None = None) -> None:
    """Fail-fast khi chạy production mà thiếu secret thật."""
    s = s or get_settings()
    if not s.is_production():
        return
    problems: list[str] = []
    if not s.JWT_SECRET or s.JWT_SECRET in ("change-me", "dev-only-change-me"):
        problems.append("JWT_SECRET chưa set cho production")
    if not s.S3_SECRET_KEY or s.S3_SECRET_KEY in ("minio12345", "minio12345-dev-only"):
        problems.append("S3_SECRET_KEY chưa set cho production")
    # CORS_ORIGINS rỗng = tắt CORS cho browser (app mobile không cần CORS);
    # chỉ chặn wildcard vì sẽ mở API cho mọi website.
    origins = s.cors_origin_list()
    if "*" in origins:
        problems.append("CORS_ORIGINS không được chứa '*'")
    # Production không được dùng mặc định dev (tin loopback/private) vì có
    # thể bị giả mạo IP qua header proxy; phải khai báo tường minh hoặc
    # opt-out bằng 'none' khi API không đứng sau reverse proxy.
    proxy_entries = [
        p.strip() for p in (s.TRUSTED_PROXY_IPS or "").split(",") if p.strip()
    ]
    if not proxy_entries or ",".join(proxy_entries) == DEFAULT_TRUSTED_PROXY_IPS:
        problems.append(
            "TRUSTED_PROXY_IPS chưa set cho production: khai báo danh sách "
            "IP/CIDR proxy tin cậy, hoặc đặt "
            f"'{TRUSTED_PROXY_OPT_OUT}' nếu API không đứng sau proxy"
        )
    elif [p.lower() for p in proxy_entries] != [TRUSTED_PROXY_OPT_OUT]:
        for part in proxy_entries:
            try:
                ipaddress.ip_network(part, strict=False)
            except ValueError:
                problems.append(f"TRUSTED_PROXY_IPS không hợp lệ: {part!r}")
    if problems:
        raise RuntimeError("Cấu hình production thiếu: " + "; ".join(problems))
