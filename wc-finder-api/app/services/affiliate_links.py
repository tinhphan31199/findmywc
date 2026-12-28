import re
from urllib.parse import urlsplit

MAX_URL_LENGTH = 2000
MAX_DOMAIN_LENGTH = 253

_LABEL_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
# Ký tự điều khiển, khoảng trắng và dấu \ dễ bị trình duyệt hiểu khác nhau
# giữa các nền tảng — từ chối trước khi lưu hoặc redirect.
_UNSAFE_URL_CHARS = re.compile(r"[\x00-\x20\x7f\\]")

AFFILIATE_DISCLOSURE = (
    "Một số sản phẩm là liên kết tiếp thị. Flushy có thể nhận hoa hồng "
    "nếu bạn mua qua liên kết, giá bạn trả không đổi."
)
AFFILIATE_PRICE_NOTE = (
    "Giá tham khảo, có thể thay đổi theo nhà cung cấp và chương trình khuyến mãi."
)


def normalize_domain(raw: str) -> str:
    domain = raw.strip().lower().rstrip(".")
    if not domain or len(domain) > MAX_DOMAIN_LENGTH:
        raise ValueError("Tên miền không hợp lệ.")
    if "://" in domain or "/" in domain or ":" in domain or "*" in domain:
        raise ValueError("Tên miền chỉ gồm tên miền gốc, không kèm giao thức hoặc đường dẫn.")
    labels = domain.split(".")
    if len(labels) < 2 or not all(_LABEL_RE.match(label) for label in labels):
        raise ValueError("Tên miền không hợp lệ.")
    if not any(ch.isalpha() for ch in labels[-1]):
        raise ValueError("Tên miền không hợp lệ.")
    return domain


def normalize_allowed_domains(raw: str | None) -> list[str]:
    if raw is None:
        raise ValueError("Cần ít nhất một tên miền được phép.")
    parts = [part for part in re.split(r"[\s,;]+", raw.strip()) if part]
    if not parts:
        raise ValueError("Cần ít nhất một tên miền được phép.")
    normalized: list[str] = []
    for part in parts:
        domain = normalize_domain(part)
        if domain not in normalized:
            normalized.append(domain)
    return normalized


def host_matches_allowlist(host: str, allowed_domains: list[str]) -> bool:
    normalized_host = host.lower().rstrip(".")
    for domain in allowed_domains:
        if normalized_host == domain or normalized_host.endswith(f".{domain}"):
            return True
    return False


def validate_affiliate_url(raw_url: str | None, allowed_domains_raw: str | list[str]) -> str:
    url = (raw_url or "").strip()
    if not url:
        raise ValueError("Liên kết tiếp thị không được để trống.")
    if len(url) > MAX_URL_LENGTH:
        raise ValueError("Liên kết tiếp thị quá dài.")
    if _UNSAFE_URL_CHARS.search(url):
        raise ValueError("Liên kết tiếp thị chứa ký tự không hợp lệ.")

    parsed = urlsplit(url)
    if parsed.scheme.lower() != "https":
        raise ValueError("Liên kết tiếp thị phải dùng HTTPS.")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Liên kết tiếp thị không được chứa thông tin đăng nhập.")
    try:
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Cổng trong liên kết không hợp lệ.") from exc
    if port is not None and port != 443:
        raise ValueError("Liên kết tiếp thị chỉ được dùng cổng HTTPS mặc định.")

    host = parsed.hostname
    if not host:
        raise ValueError("Liên kết tiếp thị thiếu tên miền.")
    try:
        normalized_host = normalize_domain(host)
    except ValueError as exc:
        raise ValueError("Tên miền trong liên kết không hợp lệ.") from exc

    if isinstance(allowed_domains_raw, str):
        domains = normalize_allowed_domains(allowed_domains_raw)
    else:
        domains = [normalize_domain(item) for item in allowed_domains_raw]
    if not host_matches_allowlist(normalized_host, domains):
        raise ValueError("Tên miền của liên kết không nằm trong danh sách cho phép.")

    return url
