import re
from typing import Dict, Optional, Tuple


# Reference mandi rates (₹/kg) & category mapping for Indian crops
CROP_CATALOG: Dict[str, Tuple[str, float, str]] = {
    "brinjal": ("vegetables", 21.0, "high"),
    "tomato": ("vegetables", 22.0, "high"),
    "potato": ("vegetables", 18.0, "stable"),
    "onion": ("vegetables", 26.0, "high"),
    "cauliflower": ("vegetables", 20.0, "moderate"),
    "okra": ("vegetables", 28.0, "high"),
    "cabbage": ("vegetables", 15.0, "stable"),
    "spinach": ("vegetables", 18.0, "moderate"),
    "carrot": ("vegetables", 24.0, "moderate"),
    "wheat": ("grains", 24.0, "stable"),
    "rice": ("grains", 34.0, "high"),
    "maize": ("grains", 21.0, "moderate"),
    "millet": ("grains", 30.0, "moderate"),
    "mango": ("fruits", 55.0, "high"),
    "banana": ("fruits", 26.0, "stable"),
    "apple": ("fruits", 85.0, "high"),
    "pomegranate": ("fruits", 90.0, "high"),
    "guava": ("fruits", 32.0, "moderate"),
    "turmeric": ("spices", 110.0, "high"),
    "chilli": ("spices", 130.0, "high"),
    "ginger": ("spices", 85.0, "high"),
    "garlic": ("spices", 120.0, "high"),
    "coriander": ("spices", 75.0, "moderate"),
    "chickpea": ("pulses", 62.0, "stable"),
    "lentils": ("pulses", 72.0, "high"),
    "pigeon pea": ("pulses", 88.0, "high"),
    "moong": ("pulses", 82.0, "high"),
}

# Multilingual & Hinglish voice synonyms -> canonical crop key
CROP_SYNONYMS: Dict[str, str] = {
    "baingan": "brinjal",
    "baigan": "brinjal",
    "बैंगन": "brinjal",
    "बैगन": "brinjal",
    "begun": "brinjal",
    "brinjal": "brinjal",
    "eggplant": "brinjal",
    "tamatar": "tomato",
    "tamaatar": "tomato",
    "tomato": "tomato",
    "टमाटर": "tomato",
    "aloo": "potato",
    "aaloo": "potato",
    "aalooo": "potato",
    "aalu": "potato",
    "alu": "potato",
    "potato": "potato",
    "patato": "potato",
    "आलू": "potato",
    "pyaaz": "onion",
    "pyaz": "onion",
    "pyaj": "onion",
    "kanda": "onion",
    "onion": "onion",
    "onyon": "onion",
    "प्याज": "onion",
    "प्याज़": "onion",
    "gobhi": "cauliflower",
    "phool gobhi": "cauliflower",
    "cauliflower": "cauliflower",
    "गोभी": "cauliflower",
    "फूलगोभी": "cauliflower",
    "bhindi": "okra",
    "okra": "okra",
    "ladyfinger": "okra",
    "भिंडी": "okra",
    "patta gobhi": "cabbage",
    "cabbage": "cabbage",
    "पत्तागोभी": "cabbage",
    "palak": "spinach",
    "spinach": "spinach",
    "पालक": "spinach",
    "gajar": "carrot",
    "carrot": "carrot",
    "गाजर": "carrot",
    "gehun": "wheat",
    "gehu": "wheat",
    "wheat": "wheat",
    "गेहूं": "wheat",
    "गेहूँ": "wheat",
    "chawal": "rice",
    "dhan": "rice",
    "paddy": "rice",
    "rice": "rice",
    "चावल": "rice",
    "धान": "rice",
    "makka": "maize",
    "maize": "maize",
    "मक्का": "maize",
    "bajra": "millet",
    "jowar": "millet",
    "millet": "millet",
    "बाजरा": "millet",
    "aam": "mango",
    "mango": "mango",
    "आम": "mango",
    "kela": "banana",
    "banana": "banana",
    "केला": "banana",
    "seb": "apple",
    "apple": "apple",
    "सेब": "apple",
    "anaar": "pomegranate",
    "anar": "pomegranate",
    "pomegranate": "pomegranate",
    "अनार": "pomegranate",
    "amrood": "guava",
    "guava": "guava",
    "अमरूद": "guava",
    "haldi": "turmeric",
    "turmeric": "turmeric",
    "हल्दी": "turmeric",
    "mirch": "chilli",
    "mirchi": "chilli",
    "मिर्च": "chilli",
    "chilli": "chilli",
    "मिर्च": "chilli",
    "adrak": "ginger",
    "ginger": "ginger",
    "lahsun": "garlic",
    "garlic": "garlic",
    "dhaniya": "coriander",
    "coriander": "coriander",
    "chana": "chickpea",
    "chickpea": "chickpea",
    "चना": "chickpea",
    "masoor": "lentils",
    "dal": "lentils",
    "lentils": "lentils",
    "arhar": "pigeon pea",
    "toor": "pigeon pea",
    "tur": "pigeon pea",
    "moong": "moong",
}


def resolve_mandi_reference(crop_name: str, db=None) -> Tuple[str, float, str]:
    """Look up canonical category, mandi reference price (₹/kg), and demand trend (DB override first)."""
    cleaned = crop_name.strip().lower()
    canonical = CROP_SYNONYMS.get(cleaned)
    if not canonical:
        for key, target in CROP_SYNONYMS.items():
            if key in cleaned:
                canonical = target
                break

    lookup_key = canonical or cleaned
    if db is not None:
        from app.models.listing import MandiPrice

        override = db.query(MandiPrice).filter(MandiPrice.crop_key == lookup_key).first()
        if override:
            return (override.category, override.mandi_price_per_kg, override.demand_trend)

    if canonical and canonical in CROP_CATALOG:
        return CROP_CATALOG[canonical]
    return ("vegetables", 25.0, "moderate")


def expand_crop_search_terms(query: str) -> list[str]:
    """Expand Hindi/Hinglish/regional crop queries into canonical search terms."""
    cleaned = query.strip().lower()
    terms = [cleaned]
    canonical = CROP_SYNONYMS.get(cleaned)
    if not canonical:
        for key, target in CROP_SYNONYMS.items():
            if key in cleaned:
                canonical = target
                break
    if canonical and canonical not in terms:
        terms.append(canonical)
    return terms


def suggest_crop_price(crop: str, district: Optional[str] = None, db=None) -> dict:
    """Return AI Fair Price Advisor recommendation for a crop and optional district."""
    category, mandi_ref, demand_trend = resolve_mandi_reference(crop, db=db)
    middleman_est = round(mandi_ref * 0.82, 2)
    suggested_min = round(mandi_ref * 1.09, 1)
    suggested_max = round(mandi_ref * 1.27, 1)

    location_label = f"{district} mandi" if district else "regional mandi"
    advisory = (
        f"{demand_trend.capitalize()} local demand in {location_label}; "
        f"avoid selling below ₹{suggested_min:g}/kg."
    )
    return {
        "crop": crop.strip().title(),
        "mandi_ref_price_per_kg": mandi_ref,
        "middleman_est_price_per_kg": middleman_est,
        "suggested_min_price_per_kg": suggested_min,
        "suggested_max_price_per_kg": suggested_max,
        "demand_trend": demand_trend,
        "advisory": advisory,
    }


def _normalize_devanagari_digits(text: str) -> str:
    trans = str.maketrans("०१२३४५६७८९", "0123456789")
    return text.translate(trans)


def parse_voice_listing(transcript: str, language: str = "hi") -> dict:
    """Parse spoken farmer transcript into structured crop, quantity, unit, and price."""
    normalized = _normalize_devanagari_digits(transcript).strip()
    lower = normalized.lower()

    matched_crop_key = None
    for synonym in sorted(CROP_SYNONYMS.keys(), key=len, reverse=True):
        if synonym in lower:
            matched_crop_key = CROP_SYNONYMS[synonym]
            break

    if matched_crop_key:
        crop_name = matched_crop_key.title()
        category, _, _ = CROP_CATALOG[matched_crop_key]
    else:
        crop_name = "Tomato"
        category = "vegetables"

    # Detect quantity + unit
    qty_match = re.search(
        r"(\d+(?:\.\d+)?)\s*(quintal|kwintal|qtl|क्विंटल|kg|kilo|kilogram|किलो)",
        lower,
    )
    quantity: Optional[float] = None
    unit = "kg"
    if qty_match:
        quantity = float(qty_match.group(1))
        unit_token = qty_match.group(2)
        if unit_token in {"quintal", "kwintal", "qtl", "क्विंटल"}:
            unit = "quintal"
        else:
            unit = "kg"

    # Detect price + price_unit on text with quantity removed so quantity never masks price
    text_for_price = (lower[:qty_match.start()] + " " + lower[qty_match.end():]) if qty_match else lower
    price: Optional[float] = None
    price_unit = "kg"
    price_match = re.search(
        r"(?:₹|rs\.?|rupaye|rupey|rupay|rupees|rupee|रुपये|रुपए|@|rate|bhav)?\s*(\d+(?:\.\d+)?)\s*(?:₹|rs\.?|rupaye|rupey|rupay|rupees|rupee|रुपये|रुपए)?\s*(?:per|prati|/|ka|ki|ke)?\s*(quintal|kwintal|qtl|क्विंटल|kg|kilo|किलो)\b",
        text_for_price,
    )
    all_numbers = re.findall(r"\d+(?:\.\d+)?", text_for_price)
    if price_match:
        price = float(price_match.group(1))
        p_unit_token = price_match.group(2)
        price_unit = "quintal" if p_unit_token in {"quintal", "kwintal", "qtl", "क्विंटल"} else "kg"
    else:
        tail = lower[qty_match.end():] if qty_match else lower
        tail_price = re.search(
            r"(\d+(?:\.\d+)?)\s*(?:₹|rs\.?|rupaye|rupey|rupay|rupees|rupee|रुपये|रुपए)?\s*(?:per|/|prati|ke)?\s*(quintal|kwintal|qtl|क्विंटल|kg|kilo|किलो)?",
            tail,
        )
        if tail_price:
            price = float(tail_price.group(1))
            if tail_price.group(2) in {"quintal", "kwintal", "qtl", "क्विंटल"}:
                price_unit = "quintal"
        elif len(all_numbers) >= 1 and quantity is not None:
            price = float(all_numbers[0])

    confidence = 0.55
    if matched_crop_key:
        confidence += 0.2
    if quantity is not None:
        confidence += 0.12
    if price is not None:
        confidence += 0.10
    confidence = round(min(confidence, 0.96), 2)

    return {
        "crop_name": crop_name,
        "category": category,
        "quantity": quantity,
        "unit": unit,
        "price": price,
        "price_unit": price_unit,
        "confidence": confidence,
    }


_LANG_TEMPLATES = {
    "en": {
        "needed": "needed",
        "price": "price",
        "offer": "Offer",
        "deal_locked": "Deal locked safely",
        "call_requested": "Masked in-app voice call requested",
    },
    "hi": {
        "needed": "चाहिए",
        "price": "भाव क्या होगा?",
        "offer": "प्रस्ताव",
        "deal_locked": "सौदा सुरक्षित लॉक हो गया",
        "call_requested": "मास्क्ड इन-ऐप कॉल का अनुरोध किया गया",
    },
    "ta": {
        "needed": "தேவை",
        "price": "விலை என்ன?",
        "offer": "சலுகை",
        "deal_locked": "ஒப்பந்தம் பாதுகாப்பாக உறுதி செய்யப்பட்டது",
        "call_requested": "மறைக்கப்பட்ட அழைப்பு கோரிக்கை",
    },
    "te": {
        "needed": "కావాలి",
        "price": "ధర ఎంత?",
        "offer": "ఆఫర్",
        "deal_locked": "డీల్ సురక్షితంగా లాక్ చేయబడింది",
        "call_requested": "మాస్క్డ్ ఇన్-యాప్ కాల్ అభ్యర్థన",
    },
    "bn": {
        "needed": "দরকার",
        "price": "দাম কত?",
        "offer": "অফার",
        "deal_locked": "চুক্তি নিরাপদে লক হয়েছে",
        "call_requested": "মাস্কড ইন-অ্যাপ কল অনুরোধ",
    },
    "mr": {
        "needed": "हवे आहे",
        "price": "दर काय आहे?",
        "offer": "प्रस्ताव",
        "deal_locked": "व्यवहार सुरक्षित लॉक झाला",
        "call_requested": "मास्क्ड इन-अॅप कॉल विनंती",
    },
    "gu": {
        "needed": "જોઈએ છે",
        "price": "ભાવ શું છે?",
        "offer": "ઓફર",
        "deal_locked": "સોદો સુરક્ષિત રીતે લોક થયો",
        "call_requested": "માસ્ક્ડ ઇન-એપ કોલ વિનંતી",
    },
    "pa": {
        "needed": "ਚਾਹੀਦਾ ਹੈ",
        "price": "ਕੀ ਰੇਟ ਹੈ?",
        "offer": "ਪੇਸ਼ਕਸ਼",
        "deal_locked": "ਸੌਦਾ ਸੁਰੱਖਿਅਤ ਲੌਕ ਹੋ ਗਿਆ",
        "call_requested": "ਮਾਸਕਡ ਇਨ-ਐਪ ਕਾਲ ਬੇਨਤੀ",
    },
    "kn": {
        "needed": "ಬೇಕು",
        "price": "ದರ ಎಷ್ಟು?",
        "offer": "ಕೊಡುಗೆ",
        "deal_locked": "ಒಪ್ಪಂದ ಸುರಕ್ಷಿತವಾಗಿ ಲಾಕ್ ಆಗಿದೆ",
        "call_requested": "ಮಾಸ್ಕ್ಡ್ ಇನ್-ಆಪ್ ಕರೆ ವಿನಂತಿ",
    },
    "ml": {
        "needed": "ആവശ്യമാണ്",
        "price": "വില എത്രയാണ്?",
        "offer": "ഓഫർ",
        "deal_locked": "കരാർ സുരക്ഷിതമായി ലോക്ക് ചെയ്തു",
        "call_requested": "മാസ്ക്ഡ് ഇൻ-ആപ്പ് കോൾ അഭ്യർത്ഥന",
    },
    "or": {
        "needed": "ଦରକାର",
        "price": "ଦର କେତେ?",
        "offer": "ଅଫର୍",
        "deal_locked": "ଡିଲ୍ ସୁରକ୍ଷିତ ଭାବେ ଲକ୍ ହୋଇଛି",
        "call_requested": "ମାସ୍କଡ୍ ଇନ୍-ଆପ୍ କଲ୍ ଅନୁରୋଧ",
    },
    "ur": {
        "needed": "درکار ہے",
        "price": "قیمت کیا ہوگی؟",
        "offer": "پیشکش",
        "deal_locked": "معاہدہ محفوظ طور پر لاک ہو گیا",
        "call_requested": "ماسکڈ ان ایپ کال کی درخواست",
    },
}

_UNIT_TRANSLATIONS = {
    "ta": "கிலோ",
    "hi": "किलो",
    "te": "కిలో",
    "bn": "কেজি",
    "mr": "किलो",
    "gu": "કિલો",
    "pa": "ਕਿਲੋ",
    "kn": "ಕೆಜಿ",
    "ml": "കിലോ",
    "or": "କିଲୋ",
    "ur": "کلو",
    "en": "kg",
}


def translate_text(text: str, target_lang: str) -> str:
    """Translate chat/agricultural text cleanly for supported Indian languages."""
    lang = target_lang.strip().lower()
    if lang not in _LANG_TEMPLATES:
        lang = "en"

    cleaned = text.strip()
    lower = cleaned.lower()

    # Handle structured quantity requests like "50 kg chahiye" or "50 kg chahiye, kya rate hoga?"
    qty_req = re.search(r"(\d+(?:\.\d+)?)\s*(kg|kilo|quintal)", lower)
    if qty_req and any(tok in lower for tok in ["chahiye", "need", "want", "required"]):
        qty_val = qty_req.group(1)
        unit_label = _UNIT_TRANSLATIONS.get(lang, "kg") if qty_req.group(2) in {"kg", "kilo"} else "quintal"
        phrase = f"{qty_val} {unit_label} {_LANG_TEMPLATES[lang]['needed']}"
        if any(tok in lower for tok in ["rate", "price", "bhav", "dam"]):
            phrase = f"{phrase}, {_LANG_TEMPLATES[lang]['price']}"
        return phrase

    if "offer:" in lower or "प्रस्ताव" in lower:
        return f"[{_LANG_TEMPLATES[lang]['offer']}] {cleaned}"
    if "call" in lower and ("masked" in lower or "voice" in lower):
        return _LANG_TEMPLATES[lang]["call_requested"]
    if "deal" in lower and "lock" in lower:
        return _LANG_TEMPLATES[lang]["deal_locked"]

    if lang == "en":
        return cleaned
    return f"[{lang.upper()}] {cleaned}"
