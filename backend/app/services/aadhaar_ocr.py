import gc
from io import BytesIO
import re
from typing import Optional

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from app.services.security import clean_aadhaar_digits


_OCR_ENGINE = None

_AADHAAR_KEYWORDS = (
    "aadhaar",
    "aadhar",
    "uidai",
    "government of india",
    "govt of india",
    "unique identification",
    "आधार",
    "भारत सरकार",
    "year of birth",
    "dob",
    "yob",
    "male",
    "female",
    "पुरुष",
    "महिला",
)


def _get_ocr_engine():
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


def _normalize_digits(text: str) -> str:
    return text.translate(str.maketrans("०१२३४५६७८९", "0123456789"))


def verify_aadhaar_card_image(image_bytes: bytes, expected_aadhaar: str) -> dict:
    """Verify uploaded image is a real Aadhaar card and matches the entered 12-digit number."""
    clean_expected = clean_aadhaar_digits(expected_aadhaar)
    if len(clean_expected) != 12:
        raise HTTPException(status_code=400, detail="Invalid 12-digit Aadhaar number")

    try:
        img = Image.open(BytesIO(image_bytes))
        img.verify()
        img = ImageOps.exif_transpose(Image.open(BytesIO(image_bytes))).convert("RGB")
    except (UnidentifiedImageError, Exception) as exc:
        raise HTTPException(
            status_code=400,
            detail="Uploaded Aadhaar photo is not a valid readable image file",
        ) from exc

    width, height = img.size
    if width < 200 or height < 120:
        raise HTTPException(
            status_code=400,
            detail="Aadhaar photo resolution is too small; please upload a clear card photo",
        )

    # Downscale multi-megapixel smartphone photos so RapidOCR runs fast (~0.3s) and stays well under 512MB RAM
    if max(width, height) > 1024:
        img.thumbnail((1024, 1024), Image.Resampling.LANCZOS)

    import numpy as np

    engine = _get_ocr_engine()
    result, _ = engine(np.array(img))
    gc.collect()
    lines = [str(item[1]) for item in (result or []) if len(item) >= 2]
    full_text = _normalize_digits(" ".join(lines))
    lower_text = full_text.lower()

    has_keyword = any(kw in lower_text for kw in _AADHAAR_KEYWORDS)
    compact_digits = re.sub(r"[^0-9]", "", full_text)
    found_12_digits = set(re.findall(r"\d{12}", compact_digits))

    # Also check grouped 4-4-4 Aadhaar format across lines (e.g. "4991 1866 5242")
    grouped_matches = re.findall(r"(\d{4})[\s\-]*(\d{4})[\s\-]*(\d{4})", full_text)
    for g1, g2, g3 in grouped_matches:
        found_12_digits.add(f"{g1}{g2}{g3}")

    exact_match = clean_expected in found_12_digits or clean_expected in compact_digits

    if found_12_digits and not exact_match:
        raise HTTPException(
            status_code=400,
            detail="Aadhaar number on uploaded card does not match the Aadhaar number entered",
        )

    last4 = clean_expected[-4:]
    masked_match = has_keyword and (last4 in compact_digits)

    if not exact_match and not (has_keyword and masked_match):
        raise HTTPException(
            status_code=400,
            detail="Uploaded photo does not look like an Aadhaar card matching your Aadhaar number. Please upload a clear Aadhaar card image.",
        )

    ocr_summary: Optional[str] = "Exact 12-digit Aadhaar & card text matched via OCR" if exact_match else "Aadhaar card & last-4 digits verified via OCR"
    return {
        "ocr_verified": True,
        "exact_match": exact_match,
        "ocr_summary": ocr_summary,
        "detected_lines_count": len(lines),
    }
