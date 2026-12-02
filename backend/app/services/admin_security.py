from datetime import datetime, timedelta, timezone
import json
import re
import threading
import time
from typing import Dict, List, Optional
import uuid

from fastapi import HTTPException, Request, status
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from app.config import settings
from app.models.pooling import AuditLog


ADMIN_AUDIENCE = "kisansetu-admin"
MAX_FAILED_ATTEMPTS = 5
LOCKOUT_SECONDS = 15 * 60

_lock = threading.Lock()
_FAILED_ATTEMPTS: Dict[str, List[float]] = {}
_LOCKED_UNTIL: Dict[str, float] = {}
_REVOKED_JTIS: Dict[str, float] = {}


def reset_admin_security_state_for_tests() -> None:
    with _lock:
        _FAILED_ATTEMPTS.clear()
        _LOCKED_UNTIL.clear()
        _REVOKED_JTIS.clear()


def get_client_ip(request: Optional[Request]) -> str:
    if not request:
        return "local"
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    x_real = request.headers.get("x-real-ip")
    if x_real:
        return x_real.strip()
    return request.client.host if request.client else "unknown"


def extract_device_telemetry(request: Optional[Request]) -> Dict[str, Optional[str]]:
    """Extract real client IP, device type, model, OS, and browser strictly from request headers."""
    ip = get_client_ip(request)
    if not request:
        return {
            "ip": ip,
            "device_type": "Unknown",
            "device_model": "Unknown",
            "device_os": "Unknown",
            "device_browser": "Unknown",
            "user_agent_raw": "",
        }

    ua = (request.headers.get("user-agent") or "").strip()
    ch_model = (request.headers.get("sec-ch-ua-model") or request.headers.get("x-device-model") or "").strip().strip('"')
    ch_platform = (request.headers.get("sec-ch-ua-platform") or "").strip().strip('"')
    ua_l = ua.lower()

    # OS & Device Type detection
    device_os = ch_platform or "Unknown OS"
    device_type = "Desktop"
    device_model = ch_model or ""

    if "iphone" in ua_l:
        device_type = "Mobile"
        device_os = "iOS"
        if not device_model:
            device_model = "Apple iPhone"
    elif "ipad" in ua_l:
        device_type = "Tablet"
        device_os = "iPadOS"
        if not device_model:
            device_model = "Apple iPad"
    elif "android" in ua_l:
        device_type = "Tablet" if "tablet" in ua_l or ("mobile" not in ua_l) else "Mobile"
        m_and = re.search(r"Android\s*([0-9.]+)?", ua, re.IGNORECASE)
        device_os = f"Android {m_and.group(1)}".strip() if m_and and m_and.group(1) else "Android"
        if not device_model:
            # Standard Android UA pattern: (Linux; Android 14; SM-S918B) or (Linux; Android 13; Redmi Note 12 Build/...)
            m_mod = re.search(r"Android[^;)]*;\s*([^;)]+?)(?:\s+Build/|\))", ua, re.IGNORECASE)
            if m_mod:
                cand = m_mod.group(1).strip()
                if cand and cand.lower() not in {"k", "wv", "mobile"}:
                    device_model = cand
            if not device_model:
                device_model = "Android Device"
    elif "windows" in ua_l:
        device_type = "Desktop"
        device_os = "Windows 10/11" if "windows nt 10" in ua_l else "Windows"
        if not device_model:
            device_model = "Windows PC"
    elif "macintosh" in ua_l or "mac os x" in ua_l:
        device_type = "Desktop"
        device_os = "macOS"
        if not device_model:
            device_model = "Apple Mac"
    elif "linux" in ua_l:
        device_type = "Desktop"
        device_os = "Linux"
        if not device_model:
            device_model = "Linux PC"
    elif ua:
        device_type = "API / Tool"
        device_os = "Headless"
        if not device_model:
            device_model = ua.split(" ")[0][:60]

    # Browser detection
    if "edg/" in ua_l:
        device_browser = "Microsoft Edge"
    elif "opr/" in ua_l or "opera" in ua_l:
        device_browser = "Opera"
    elif "chrome/" in ua_l and "chromium" not in ua_l:
        device_browser = "Chrome"
    elif "firefox/" in ua_l:
        device_browser = "Firefox"
    elif "safari/" in ua_l:
        device_browser = "Safari"
    elif "python" in ua_l or "httpx" in ua_l or "testclient" in ua_l:
        device_browser = ua.split(" ")[0][:40]
    else:
        device_browser = "Browser" if ua else "Unknown"

    return {
        "ip": ip[:64],
        "device_type": device_type[:32],
        "device_model": (device_model or "Unknown Device")[:120],
        "device_os": device_os[:64],
        "device_browser": device_browser[:64],
        "user_agent_raw": ua[:400],
    }


def enforce_admin_ip_allowlist(request: Optional[Request]) -> None:
    raw = (settings.ADMIN_ALLOWED_IPS or "").strip()
    if not raw:
        return
    allowed = {ip.strip() for ip in raw.split(",") if ip.strip()}
    client_ip = get_client_ip(request)
    if client_ip not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin portal access denied from this IP address.",
        )


def check_admin_lockout(key: str) -> None:
    now = time.time()
    with _lock:
        until = _LOCKED_UNTIL.get(key, 0.0)
        if until > now:
            wait_mins = max(1, int((until - now + 59) // 60))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Too many failed admin login attempts. Locked for {wait_mins} minute(s).",
            )
        elif key in _LOCKED_UNTIL:
            del _LOCKED_UNTIL[key]


def record_admin_failed_attempt(key: str, db: Optional[Session] = None, actor_hint: str = "", ip: str = "unknown") -> int:
    now = time.time()
    with _lock:
        recent = [t for t in _FAILED_ATTEMPTS.get(key, []) if now - t < LOCKOUT_SECONDS]
        recent.append(now)
        _FAILED_ATTEMPTS[key] = recent
        count = len(recent)
        if count >= MAX_FAILED_ATTEMPTS:
            _LOCKED_UNTIL[key] = now + LOCKOUT_SECONDS

    if db is not None:
        db.add(
            AuditLog(
                actor_id=None,
                actor_role="security",
                action="admin_login_locked" if count >= MAX_FAILED_ATTEMPTS else "admin_login_failed",
                entity_type="admin_auth",
                entity_id=actor_hint[:64] or "unknown",
                details_json=json.dumps({"ip": ip, "attempt": count, "locked": count >= MAX_FAILED_ATTEMPTS}),
            )
        )
        db.commit()
    return count


def clear_admin_failed_attempts(key: str) -> None:
    with _lock:
        _FAILED_ATTEMPTS.pop(key, None)
        _LOCKED_UNTIL.pop(key, None)


def create_admin_portal_token(user_id: str, expires_minutes: Optional[int] = None) -> tuple[str, str, int]:
    """Create a short-lived, audience-scoped JWT exclusively for the standalone Admin Portal."""
    mins = expires_minutes or settings.ADMIN_TOKEN_EXPIRE_MINUTES
    jti = uuid.uuid4().hex
    expire = datetime.now(timezone.utc) + timedelta(minutes=mins)
    payload = {
        "sub": user_id,
        "aud": ADMIN_AUDIENCE,
        "scope": "admin_portal",
        "jti": jti,
        "exp": expire,
    }
    token = jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)
    return token, jti, mins * 60


def decode_admin_portal_token(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            audience=ADMIN_AUDIENCE,
        )
        jti = payload.get("jti")
        if jti and is_admin_jti_revoked(jti):
            return None
        return payload
    except JWTError:
        return None


def revoke_admin_token(token: str) -> Optional[str]:
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            options={"verify_aud": False},
        )
        jti = payload.get("jti")
        exp = float(payload.get("exp") or (time.time() + 3600))
        if jti:
            with _lock:
                _REVOKED_JTIS[jti] = exp
            return jti
    except JWTError:
        pass
    return None


def is_admin_jti_revoked(jti: str) -> bool:
    now = time.time()
    with _lock:
        # Clean expired revocations
        expired = [k for k, v in _REVOKED_JTIS.items() if v < now]
        for k in expired:
            del _REVOKED_JTIS[k]
        return jti in _REVOKED_JTIS


def record_admin_audit(
    db: Session,
    admin_id: Optional[str],
    action: str,
    entity_type: str,
    entity_id: str,
    request: Optional[Request] = None,
    details: Optional[dict] = None,
) -> None:
    payload = dict(details or {})
    if request:
        payload["ip"] = get_client_ip(request)
        ua = request.headers.get("user-agent", "")
        if ua:
            payload["user_agent"] = ua[:120]
    db.add(
        AuditLog(
            actor_id=admin_id,
            actor_role="admin",
            action=action,
            entity_type=entity_type,
            entity_id=entity_id[:64],
            details_json=json.dumps(payload),
        )
    )
