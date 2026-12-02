from io import BytesIO
from pathlib import Path
import uuid
from fastapi import HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError

from app.config import settings


MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB limit per uploaded image
ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "application/octet-stream",
}
ALLOWED_PIL_FORMATS = {"JPEG", "PNG", "WEBP"}


def _safe_suffix(filename: str | None) -> str:
    if not filename:
        return ".jpg"
    suffix = Path(filename).suffix.lower()
    if suffix in {".jpg", ".jpeg", ".png", ".webp"}:
        return suffix
    raise HTTPException(status_code=400, detail="Only .jpg, .jpeg, .png, and .webp images are allowed")


async def _read_validated_image(upload: UploadFile) -> bytes:
    content_type = (upload.content_type or "").lower().strip()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported upload content type: {content_type}")
    content = await upload.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Uploaded file exceeds 5 MB limit")
    try:
        with Image.open(BytesIO(content)) as img:
            fmt = (img.format or "").upper()
            img.verify()
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise HTTPException(
            status_code=400,
            detail="Invalid or corrupted image file. Only genuine JPG, PNG, or WEBP images are allowed.",
        ) from exc
    if fmt not in ALLOWED_PIL_FORMATS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported image encoding ({fmt}). Only JPG, PNG, and WEBP are allowed.",
        )
    return content


async def save_public_media(upload: UploadFile, prefix: str = "media") -> str:
    """Save a public crop or profile image and return its /media/... URL."""
    filename = f"{prefix}_{uuid.uuid4().hex[:12]}{_safe_suffix(upload.filename)}"
    target = settings.public_media_path / filename
    content = await _read_validated_image(upload)
    target.write_bytes(content)
    return f"/media/{filename}"


async def save_private_kyc(upload: UploadFile, user_id: str) -> str:
    """Save a private Aadhaar document to uploads/private_kyc/ (never served publicly)."""
    filename = f"kyc_{user_id}_{uuid.uuid4().hex[:8]}{_safe_suffix(upload.filename)}"
    target = settings.private_kyc_path / filename
    content = await _read_validated_image(upload)
    target.write_bytes(content)
    return f"private_kyc/{filename}"


def save_private_kyc_bytes(content: bytes, filename_orig: str | None, user_id: str) -> str:
    """Save pre-validated/OCR-checked Aadhaar image bytes privately."""
    filename = f"kyc_{user_id}_{uuid.uuid4().hex[:8]}{_safe_suffix(filename_orig)}"
    target = settings.private_kyc_path / filename
    target.write_bytes(content)
    return f"private_kyc/{filename}"
