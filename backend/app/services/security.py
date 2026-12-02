from datetime import datetime, timedelta, timezone
import hashlib
import re
import secrets
from typing import Optional

import bcrypt
from jose import JWTError, jwt

from app.config import settings


# Standard Verhoeff tables for 12-digit Aadhaar checksum validation
_VERHOEFF_D = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
]

_VERHOEFF_P = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
]


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, expires_delta: Optional[timedelta] = None) -> str:
    """Create a signed JWT access token for the given user ID."""
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload = {"sub": user_id, "exp": expire}
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[str]:
    """Decode and validate a JWT access token, returning the subject user_id or None."""
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        return payload.get("sub")
    except JWTError:
        return None


def normalize_phone(phone: str) -> str:
    """Normalize an Indian phone number to its canonical 10-digit form when applicable."""
    digits = re.sub(r"\D", "", phone.strip())
    if len(digits) == 12 and digits.startswith("91"):
        return digits[2:]
    if len(digits) == 11 and digits.startswith("0"):
        return digits[1:]
    return digits


def hash_phone_login(phone: str) -> str:
    """Return a deterministic SHA-256 lookup hash for a normalized phone number."""
    normalized = normalize_phone(phone)
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def mask_phone(phone: Optional[str]) -> Optional[str]:
    """Mask all but the last 4 digits of a phone number."""
    if not phone:
        return None
    digits = re.sub(r"\D", "", phone)
    if len(digits) <= 4:
        return "X" * len(digits)
    return ("X" * (len(digits) - 4)) + digits[-4:]


def clean_aadhaar_digits(aadhaar: str) -> str:
    """Strip spaces and hyphens from an Aadhaar input string."""
    return re.sub(r"[\s-]", "", aadhaar.strip())


def is_valid_aadhaar_verhoeff(aadhaar: str) -> bool:
    """Validate a 12-digit Aadhaar number using the Verhoeff checksum algorithm."""
    digits = clean_aadhaar_digits(aadhaar)
    if not re.fullmatch(r"\d{12}", digits):
        return False
    if len(set(digits)) == 1:
        return False

    checksum = 0
    for idx, ch in enumerate(reversed(digits)):
        checksum = _VERHOEFF_D[checksum][_VERHOEFF_P[idx % 8][int(ch)]]
    return checksum == 0


def mask_aadhaar(aadhaar: str) -> str:
    """Format a 12-digit Aadhaar number as XXXX-XXXX-1234."""
    digits = clean_aadhaar_digits(aadhaar)
    return f"XXXX-XXXX-{digits[-4:]}"


def hash_aadhaar(aadhaar: str) -> str:
    """Return SHA-256 hex digest of a 12-digit Aadhaar number for duplicate prevention."""
    digits = clean_aadhaar_digits(aadhaar)
    return hashlib.sha256(digits.encode("utf-8")).hexdigest()


def is_valid_indian_phone(phone: str) -> bool:
    """Validate that a normalized phone number is exactly 10 digits."""
    digits = normalize_phone(phone)
    return bool(re.fullmatch(r"\d{10}", digits))


def validate_strong_password(password: str) -> Optional[str]:
    """Return an error reason if password fails strong policy, else None."""
    if len(password) < 8:
        return "Password must be at least 8 characters long"
    if not re.search(r"[A-Z]", password):
        return "Password must contain at least one uppercase letter (A-Z)"
    if not re.search(r"[a-z]", password):
        return "Password must contain at least one lowercase letter (a-z)"
    if not re.search(r"\d", password):
        return "Password must contain at least one number (0-9)"
    if not re.search(r"[^A-Za-z0-9]", password):
        return "Password must contain at least one special character (!@#$%^&*)"
    return None


def generate_otp_code() -> str:
    """Generate a cryptographically random 6-digit numeric OTP."""
    return f"{secrets.randbelow(900000) + 100000}"


def hash_otp(identifier: str, purpose: str, otp: str) -> str:
    """Hash OTP bound to normalized identifier and purpose."""
    raw = f"{identifier.strip().lower()}:{purpose}:{otp.strip()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
