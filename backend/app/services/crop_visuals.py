from pathlib import Path
from typing import Dict

from app.config import settings
from app.services.ai_advisor import CROP_CATALOG, CROP_SYNONYMS


_TYPO_ALIASES: Dict[str, str] = {
    "patato": "potato",
    "poteto": "potato",
    "tamato": "tomato",
    "tometo": "tomato",
    "onyon": "onion",
    "onoin": "onion",
    "brinjol": "brinjal",
    "brijal": "brinjal",
    "weat": "wheat",
    "ryce": "rice",
    "mengo": "mango",
    "chana dal": "chickpea",
}


_CROP_THEME: Dict[str, tuple[str, str, str, str]] = {
    # crop_key: (bg_start, bg_end, accent, label)
    "potato": ("#7c5836", "#5c3d24", "#e6c79c", "Fresh Potato"),
    "tomato": ("#b91c1c", "#7f1d1d", "#fca5a5", "Farm Tomato"),
    "brinjal": ("#581c87", "#3b0764", "#d8b4fe", "Fresh Brinjal"),
    "onion": ("#9d174d", "#701a75", "#f9a8d4", "Red Onion"),
    "cauliflower": ("#15803d", "#14532d", "#f8fafc", "Cauliflower"),
    "okra": ("#166534", "#052e16", "#86efac", "Green Okra"),
    "cabbage": ("#16a34a", "#14532d", "#bbf7d0", "Fresh Cabbage"),
    "spinach": ("#15803d", "#064e3b", "#6ee7b7", "Green Spinach"),
    "carrot": ("#c2410c", "#9a3412", "#fdba74", "Sweet Carrot"),
    "wheat": ("#a16207", "#713f12", "#fde047", "Golden Wheat"),
    "rice": ("#0f766e", "#134e4a", "#f8fafc", "Paddy / Rice"),
    "maize": ("#ca8a04", "#854d0e", "#fef08a", "Golden Maize"),
    "millet": ("#92400e", "#78350f", "#fcd34d", "Desi Millet"),
    "mango": ("#d97706", "#b45309", "#fde68a", "Ripe Mango"),
    "banana": ("#eab308", "#a16207", "#fef9c3", "Fresh Banana"),
    "apple": ("#dc2626", "#991b1b", "#fecaca", "Crisp Apple"),
    "pomegranate": ("#be123c", "#881337", "#fda4af", "Pomegranate"),
    "guava": ("#16a34a", "#15803d", "#dcfce7", "Fresh Guava"),
    "turmeric": ("#b45309", "#78350f", "#fbbf24", "Raw Turmeric"),
    "chilli": ("#dc2626", "#7f1d1d", "#fca5a5", "Red / Green Chilli"),
    "ginger": ("#92400e", "#78350f", "#fde68a", "Fresh Ginger"),
    "garlic": ("#475569", "#334155", "#f8fafc", "Garlic Bulbs"),
    "coriander": ("#15803d", "#064e3b", "#86efac", "Fresh Coriander"),
    "chickpea": ("#a16207", "#78350f", "#fde68a", "Desi Chana"),
    "lentils": ("#b45309", "#9a3412", "#fdba74", "Masoor Lentils"),
    "pigeon pea": ("#ca8a04", "#854d0e", "#fef08a", "Arhar / Toor Dal"),
    "moong": ("#15803d", "#14532d", "#bbf7d0", "Green Moong"),
}


def _crop_icon_svg(crop_key: str, accent: str) -> str:
    if crop_key == "tomato":
        return (
            '<circle cx="200" cy="135" r="48" fill="#ef4444" stroke="#fecaca" stroke-width="3"/>'
            '<ellipse cx="182" cy="116" rx="14" ry="8" fill="#fca5a5" opacity="0.55" transform="rotate(-25 182 116)"/>'
            '<path d="M200 84 L190 96 L176 92 L192 103 L200 112 L208 103 L224 92 L210 96 Z" fill="#16a34a"/>'
        )
    if crop_key == "potato":
        return (
            '<ellipse cx="188" cy="138" rx="44" ry="32" fill="#c69c6d" stroke="#f5deb3" stroke-width="2" transform="rotate(-12 188 138)"/>'
            '<ellipse cx="222" cy="150" rx="34" ry="25" fill="#b38654" stroke="#f5deb3" stroke-width="2" transform="rotate(14 222 150)"/>'
            '<circle cx="176" cy="132" r="2.5" fill="#6b4c35"/><circle cx="198" cy="144" r="2.5" fill="#6b4c35"/>'
        )
    if crop_key == "onion":
        return (
            '<path d="M200 82 C205 98 242 114 242 146 C242 172 222 186 200 186 C178 186 158 172 158 146 C158 114 195 98 200 82 Z" fill="#be185d" stroke="#fbcfe8" stroke-width="2.5"/>'
            '<path d="M200 88 C202 108 218 122 218 150 C218 170 209 180 200 184" fill="none" stroke="#f9a8d4" stroke-width="2"/>'
        )
    if crop_key == "brinjal":
        return (
            '<path d="M214 96 C230 118 228 164 200 182 C176 196 164 172 174 146 C184 120 198 106 214 96 Z" fill="#7e22ce" stroke="#e9d5ff" stroke-width="2.5"/>'
            '<path d="M206 94 L222 86 L228 96 L216 105 Z" fill="#22c55e"/>'
        )
    if crop_key == "mango":
        return (
            '<path d="M216 92 C240 104 242 152 214 174 C188 194 164 176 168 148 C172 120 192 94 216 92 Z" fill="#f59e0b" stroke="#fef3c7" stroke-width="2.5"/>'
            '<path d="M216 92 C224 78 238 78 244 88 C234 94 224 96 216 92 Z" fill="#22c55e"/>'
        )
    if crop_key in {"wheat", "rice", "maize", "millet"}:
        return (
            '<line x1="185" y1="185" x2="185" y2="90" stroke="#fde047" stroke-width="3.5" stroke-linecap="round"/>'
            '<line x1="215" y1="185" x2="215" y2="95" stroke="#fef08a" stroke-width="3.5" stroke-linecap="round"/>'
            '<ellipse cx="177" cy="108" rx="7" ry="12" fill="#facc15" transform="rotate(-25 177 108)"/>'
            '<ellipse cx="193" cy="116" rx="7" ry="12" fill="#facc15" transform="rotate(25 193 116)"/>'
            '<ellipse cx="207" cy="112" rx="7" ry="12" fill="#fde047" transform="rotate(-25 207 112)"/>'
            '<ellipse cx="223" cy="122" rx="7" ry="12" fill="#fde047" transform="rotate(25 223 122)"/>'
        )
    return (
        f'<circle cx="200" cy="134" r="42" fill="{accent}" fill-opacity="0.25" stroke="{accent}" stroke-width="3"/>'
        f'<path d="M200 100 C218 118 220 144 200 164 C180 144 182 118 200 100 Z" fill="{accent}"/>'
        '<path d="M200 102 L200 166" stroke="#14532d" stroke-width="2"/>'
    )


def _render_crop_svg(crop_key: str, bg1: str, bg2: str, accent: str, label: str) -> str:
    icon = _crop_icon_svg(crop_key, accent)
    safe_label = label.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'
        f'<defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">'
        f'<stop offset="0%" stop-color="{bg1}"/><stop offset="100%" stop-color="{bg2}"/></linearGradient></defs>'
        f'<rect width="400" height="300" rx="20" fill="url(#bg)"/>'
        f'<circle cx="340" cy="48" r="55" fill="{accent}" opacity="0.10"/>'
        f'<circle cx="60" cy="255" r="70" fill="{accent}" opacity="0.08"/>'
        f'{icon}'
        f'<rect x="75" y="206" width="250" height="44" rx="22" fill="#000000" fill-opacity="0.38"/>'
        f'<text x="200" y="234" font-family="system-ui, sans-serif" font-size="21" font-weight="800" fill="#ffffff" text-anchor="middle">{safe_label}</text>'
        f'<text x="200" y="274" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="{accent}" text-anchor="middle">KisanSetu Verified Crop</text>'
        f'</svg>'
    )


def canonical_crop_key(crop_name: str) -> str:
    cleaned = crop_name.strip().lower()
    if cleaned in _TYPO_ALIASES:
        return _TYPO_ALIASES[cleaned]
    if cleaned in CROP_SYNONYMS:
        return CROP_SYNONYMS[cleaned]
    for k, target in {**CROP_SYNONYMS, **_TYPO_ALIASES}.items():
        if k in cleaned:
            return target
    return cleaned.replace(" ", "_")


_RELATED_HD_FALLBACK: Dict[str, str] = {
    "maize": "wheat",
    "millet": "wheat",
    "chickpea": "wheat",
    "lentils": "wheat",
    "pigeon_pea": "wheat",
    "moong": "okra",
    "spinach": "cabbage",
    "coriander": "okra",
    "ginger": "turmeric",
    "garlic": "onion",
    "banana": "mango",
    "apple": "mango",
    "guava": "mango",
    "pomegranate": "tomato",
}

_CATEGORY_HD_FALLBACK: Dict[str, str] = {
    "vegetables": "tomato",
    "grains": "wheat",
    "fruits": "mango",
    "spices": "turmeric",
    "pulses": "wheat",
}


def resolve_default_crop_photo(crop_name: str, category: str = "vegetables") -> str:
    """Return an aesthetic HD crop photograph URL (.jpg/.png) first, with SVG fallback."""
    key = canonical_crop_key(crop_name or category)
    filename_key = key.replace(" ", "_")

    crops_dir = settings.public_media_path / "crops"
    crops_dir.mkdir(parents=True, exist_ok=True)

    # 1. Exact crop HD photograph (.jpg / .png / .webp)
    for ext in (".jpg", ".jpeg", ".png", ".webp"):
        if (crops_dir / f"{filename_key}{ext}").exists():
            return f"/media/crops/{filename_key}{ext}"

    # 2. Related crop or category HD photograph before falling back to SVG
    related_key = _RELATED_HD_FALLBACK.get(filename_key)
    if related_key:
        for ext in (".jpg", ".jpeg", ".png", ".webp"):
            if (crops_dir / f"{related_key}{ext}").exists():
                return f"/media/crops/{related_key}{ext}"

    cat = (category or "vegetables").strip().lower()
    cat_key = _CATEGORY_HD_FALLBACK.get(cat)
    if cat_key:
        for ext in (".jpg", ".jpeg", ".png", ".webp"):
            if (crops_dir / f"{cat_key}{ext}").exists():
                return f"/media/crops/{cat_key}{ext}"

    target: Path = crops_dir / f"{filename_key}.svg"

    if key in _CROP_THEME:
        bg1, bg2, accent, label = _CROP_THEME[key]
    else:
        cat_colors = {
            "vegetables": ("#15803d", "#052e16", "#bbf7d0"),
            "grains": ("#a16207", "#713f12", "#fde047"),
            "fruits": ("#d97706", "#9a3412", "#fed7aa"),
            "spices": ("#b91c1c", "#7f1d1d", "#fecaca"),
            "pulses": ("#854d0e", "#422006", "#fef08a"),
        }
        bg1, bg2, accent = cat_colors.get(cat, ("#166534", "#052e16", "#bbf7d0"))
        label = (crop_name or cat).strip().title()[:22]

    if not target.exists():
        target.write_text(_render_crop_svg(key, bg1, bg2, accent, label), encoding="utf-8")

    return f"/media/crops/{filename_key}.svg"


def ensure_all_crop_svgs() -> None:
    """Pre-generate crisp visual cards for every crop in CROP_CATALOG."""
    for crop_key, (cat, _, _) in CROP_CATALOG.items():
        resolve_default_crop_photo(crop_key, cat)
