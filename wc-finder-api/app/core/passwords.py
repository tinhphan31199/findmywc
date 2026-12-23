"""Password hashing with stdlib pbkdf2 (no extra deps). Format: pbkdf2$<iter>$<salt_hex>$<hash_hex>"""
import hashlib
import hmac
import secrets

_ITERATIONS = 600_000
# Salt cố định cho dummy_verify: không lưu hash, chỉ tốn cùng chi phí PBKDF2.
_DUMMY_SALT = bytes(16)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, _ITERATIONS)
    return f"pbkdf2${_ITERATIONS}${salt.hex()}${dk.hex()}"


def dummy_verify(password: str) -> None:
    """Chạy PBKDF2 cùng số vòng lặp với hash thật (dùng khi không tìm thấy
    user) để thời gian phản hồi không lộ email đã đăng ký hay chưa."""
    hashlib.pbkdf2_hmac("sha256", (password or "").encode(), _DUMMY_SALT, _ITERATIONS)


def verify_password(password: str, stored: str) -> bool:
    # Format lưu kèm số vòng lặp riêng nên hash cũ (vd 210k) vẫn verify được
    # sau khi tăng _ITERATIONS.
    try:
        _, iters, salt_hex, hash_hex = stored.split("$")
        dk = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), int(iters)
        )
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False
