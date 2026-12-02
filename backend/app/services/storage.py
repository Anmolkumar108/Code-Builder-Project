from pathlib import Path
import uuid
from fastapi import UploadFile

from app.config import settings


def _safe_suffix(filename: str | None) -> str:
    if not filename:
        return ".jpg"
    suffix = Path(filename).suffix.lower()
    if suffix in {".jpg", ".jpeg", ".png", ".webp"}:
        return suffix
    return ".jpg"


async def save_public_media(upload: UploadFile, prefix: str = "media") -> str:
    """Save a public crop or profile image and return its /media/... URL."""
    filename = f"{prefix}_{uuid.uuid4().hex[:12]}{_safe_suffix(upload.filename)}"
    target = settings.public_media_path / filename
    content = await upload.read()
    target.write_bytes(content)
    return f"/media/{filename}"


async def save_private_kyc(upload: UploadFile, user_id: str) -> str:
    """Save a private Aadhaar document to uploads/private_kyc/ (never served publicly)."""
    filename = f"kyc_{user_id}_{uuid.uuid4().hex[:8]}{_safe_suffix(upload.filename)}"
    target = settings.private_kyc_path / filename
    content = await upload.read()
    target.write_bytes(content)
    return f"private_kyc/{filename}"
