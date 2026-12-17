"""Send transactional email via SMTP (stdlib only)."""
import smtplib
from email.message import EmailMessage

from app.core.config import get_settings


class MailNotConfigured(Exception):
    pass


def _smtp_settings():
    s = get_settings()
    if not s.SMTP_HOST or not s.SMTP_USER or not s.SMTP_PASS:
        raise MailNotConfigured("SMTP_HOST/SMTP_USER/SMTP_PASS not set")
    return s


def smtp_configured() -> bool:
    s = get_settings()
    return bool(s.SMTP_HOST and s.SMTP_USER and s.SMTP_PASS)


def send_reset_code(to_email: str, code: str) -> None:
    s = _smtp_settings()
    msg = EmailMessage()
    msg["Subject"] = "Mã đặt lại mật khẩu Flushy"
    msg["From"] = s.SMTP_FROM or s.SMTP_USER
    msg["To"] = to_email
    msg.set_content(
        f"Mã đặt lại mật khẩu Flushy của bạn là: {code}\n\n"
        f"Mã có hiệu lực trong 10 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này."
    )
    with smtplib.SMTP(s.SMTP_HOST, s.SMTP_PORT, timeout=15) as smtp:
        smtp.starttls()
        smtp.login(s.SMTP_USER, s.SMTP_PASS)
        smtp.send_message(msg)
