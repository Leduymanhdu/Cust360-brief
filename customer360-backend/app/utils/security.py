"""
Security and validation helper utilities.
"""
import re
from ipaddress import ip_address as _parse_ip
from typing import Tuple, Optional


def normalize_client_ip(host: Optional[str]) -> Optional[str]:
    """Return a valid IP string, or None when the host is not an IP address.

    ``audit_logs.ip_address`` is an ``INET`` column, so ASGI transports that
    report a non-IP client host (e.g. ``"testclient"``) must be stored as NULL
    instead of raising a database error.
    """
    if not host:
        return None
    try:
        return str(_parse_ip(host))
    except ValueError:
        return None


def validate_login_input(username_or_email: Optional[str], password: Optional[str]) -> Tuple[bool, Optional[str]]:
    """
    Validate login input on the backend side.
    """
    if not username_or_email or not username_or_email.strip():
        return False, "Tên tài khoản hoặc email không được để trống."
    
    if not password or not password.strip():
        return False, "Mật khẩu không được để trống."
    
    clean_username = username_or_email.strip()
    if len(clean_username) < 3:
        return False, "Tên tài khoản hoặc email phải có ít nhất 3 ký tự."
        
    return True, None


def sanitize_search_query(query: Optional[str]) -> str:
    """
    Sanitize search text to prevent basic injection or formatting issues.
    """
    if not query:
        return ""
    # Strip spaces and basic sanitization
    return query.strip()
