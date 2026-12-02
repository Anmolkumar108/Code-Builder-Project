from datetime import datetime, timedelta, timezone
import json
import re
from typing import List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.models.listing import Listing
from app.models.pooling import FarmerLot, FarmerSettlement, PoolActivityLog, PoolOffer, PoolOrder
from app.models.user import User
from app.schemas.ai import CopilotActionCard, CopilotChatRequest, CopilotChatResponse, CopilotDraftState
from app.services.ai_advisor import (
    CROP_CATALOG,
    CROP_SYNONYMS,
    expand_crop_search_terms,
    parse_voice_listing,
    resolve_mandi_reference,
    suggest_crop_price,
)
from app.services.crop_visuals import resolve_default_crop_photo
from app.services.pool_matcher import canonicalize_crop, compute_pool_combinations, get_available_qty_kg
from app.services.pricing_units import price_to_per_kg, to_kg


_MONTHS = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


def _is_hindi_style(lang: str, text: str) -> bool:
    if any("\u0900" <= ch <= "\u097f" for ch in text):
        return True
    hinglish_words = ("mujhe", "bechna", "kharidna", "chahiye", "bhav", "kya", "kaise", "mera", "dikhao", "batao", "paisa", "aaj", "kal")
    lower = text.lower()
    if any(w in lower for w in hinglish_words):
        return True
    return lang.lower().startswith("hi")


def _extract_target_date_and_strip(text: str) -> tuple[Optional[str], str]:
    lower = text.lower()
    now = datetime.now(timezone.utc)
    stripped = text

    if any(k in lower for k in ("aaj", "आज", "today")):
        return now.strftime("%Y-%m-%d"), stripped
    if any(k in lower for k in ("kal", "कल", "tomorrow")):
        return (now + timedelta(days=1)).strftime("%Y-%m-%d"), stripped
    if any(k in lower for k in ("parso", "परसों")):
        return (now + timedelta(days=2)).strftime("%Y-%m-%d"), stripped

    m_rel = re.search(r"\b(\d+)\s*(?:din|days?|day)\b", lower)
    if m_rel:
        stripped = re.sub(r"\b\d+\s*(?:din|days?|day)\b", " ", stripped, flags=re.IGNORECASE)
        return (now + timedelta(days=min(int(m_rel.group(1)), 180))).strftime("%Y-%m-%d"), stripped

    m_iso = re.search(r"\b(20\d{2})-(\d{1,2})-(\d{1,2})\b", lower)
    if m_iso:
        y, mo, d = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            stripped = re.sub(r"\b20\d{2}-\d{1,2}-\d{1,2}\b", " ", stripped)
            return f"{y:04d}-{mo:02d}-{d:02d}", stripped

    m_dmy = re.search(r"\b(\d{1,2})[/-](\d{1,2})(?:[/-](20\d{2}))?\b", lower)
    if m_dmy:
        d, mo = int(m_dmy.group(1)), int(m_dmy.group(2))
        y = int(m_dmy.group(3)) if m_dmy.group(3) else now.year
        if 1 <= mo <= 12 and 1 <= d <= 31:
            stripped = re.sub(r"\b\d{1,2}[/-]\d{1,2}(?:[/-]20\d{2})?\b", " ", stripped)
            return f"{y:04d}-{mo:02d}-{d:02d}", stripped

    m_mon = re.search(
        r"\b(\d{1,2})\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b",
        lower,
    )
    if m_mon:
        d = int(m_mon.group(1))
        mo = _MONTHS[m_mon.group(2)]
        y = now.year
        if 1 <= d <= 31:
            candidate = datetime(y, mo, min(d, 28), tzinfo=timezone.utc)
            if candidate.date() < now.date() - timedelta(days=2):
                y += 1
            stripped = re.sub(
                r"\b\d{1,2}\s*(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b",
                " ",
                stripped,
                flags=re.IGNORECASE,
            )
            return f"{y:04d}-{mo:02d}-{d:02d}", stripped
    return None, stripped


def _extract_crop_only(text: str) -> Optional[str]:
    lower = text.lower()
    for synonym in sorted(CROP_SYNONYMS.keys(), key=len, reverse=True):
        if synonym in lower:
            return CROP_SYNONYMS[synonym]
    return None


def _extract_grade(text: str) -> Optional[str]:
    lower = text.lower()
    if "organic" in lower or "जैविक" in lower:
        return "Organic"
    if "grade b" in lower or "b grade" in lower:
        return "B"
    if "grade a" in lower or "a grade" in lower:
        return "A"
    return None


def _page_help_suggestions(path: str, hi: bool) -> List[str]:
    if path.startswith("/sell"):
        return (
            ["500 kg आलू 10 Dec तक ₹22/kg में बेचना है", "आलू का मंडी भाव बताओ", "मेरी लिस्टिंग दिखाओ"]
            if hi
            else ["Sell 500 kg Potato at ₹22/kg by 10 Dec", "Check Potato mandi rate", "Show my listings"]
        )
    if path.startswith("/buy"):
        return (
            ["₹25/kg से कम में आलू दिखाओ", "100 kg टमाटर के लिए Smart Pool बनाओ", "कैसे खरीदें और चैट करें?"]
            if hi
            else ["Show Potato under ₹25/kg", "Create Smart Pool for 100 kg Tomato", "How do I buy & chat?"]
        )
    if path.startswith("/pool"):
        return (
            ["100 kg आलू ₹19.8/kg तक Smart Pool बनाओ", "पूल रिप्लेसमेंट कैसे काम करता है?", "मेरे ऑफ़र पेज पर ले चलो"]
            if hi
            else ["Create Smart Pool for 100 kg Potato <= ₹19.8/kg", "How does auto-replacement work?", "Go to Farmer Offers"]
        )
    if path.startswith("/farmer/pools"):
        return (
            ["मेरे नए पूल ऑफ़र और पेमेंट बताओ", "फसल बेचना है", "मेरा Trust Score और पेमेंट समझाइए"]
            if hi
            else ["Check my pool offers & settlements", "Sell my harvest", "Explain lot settlement breakdown"]
        )
    return (
        ["मुझे फसल बेचना है", "सस्ती फसल खरीदनी है", "100 kg आलू का Smart Pool बनाओ", "मंडी भाव और मेरी कमाई बताओ"]
        if hi
        else ["I want to sell crops", "Find affordable crops", "Create 100 kg Potato Smart Pool", "Check mandi rates & my offers"]
    )


def _sanitized_photos(urls: List[str]) -> List[str]:
    return [
        u.strip()
        for u in urls
        if u and (u.strip().startswith("/media/") or u.strip().startswith("http://") or u.strip().startswith("https://"))
    ]


def handle_copilot_turn(
    req: CopilotChatRequest,
    current_user: Optional[User],
    db: Session,
) -> CopilotChatResponse:
    text = (req.message or "").strip()
    lower = text.lower()
    hi = _is_hindi_style(req.language, text)
    draft = req.draft.model_copy(deep=True) if req.draft else CopilotDraftState()

    # Merge any newly uploaded photos into draft immediately
    merged_photos = _sanitized_photos([*draft.photos, *req.attached_photos])
    draft.photos = list(dict.fromkeys(merged_photos))

    # Reset draft if user explicitly cancels or changes topic
    if any(w in lower for w in ("cancel", "reset", "chhodo", "नया शुरू", "band karo")):
        draft = CopilotDraftState()
        reply = (
            "ठीक है, मैंने पिछला ड्राफ्ट साफ़ कर दिया है। बताइए अब मैं आपकी क्या मदद करूँ — फसल बेचना, खरीदना, Smart Pool बनाना, या मंडी भाव देखना?"
            if hi
            else "Cleared your previous draft. How can I help you next — sell produce, search crops, create a Smart Pool, or check mandi rates?"
        )
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="reset",
            draft=draft,
            suggestions=_page_help_suggestions(req.current_path, hi),
        )

    # Intent routing
    wants_sell = any(w in lower for w in ("bechna", "bech", "sell", "बेचना", "बेच", "listing", "लिस्टिंग"))
    wants_pool = any(w in lower for w in ("pool", "पूल", "bulk", "combine", "quintal chahiye", "ton chahiye"))
    wants_buy = any(w in lower for w in ("kharid", "khareed", "buy", "खरीद", "chahiye", "चाहिए", "dikhao", "दिखाओ", "dhundh", "search"))
    wants_status = any(w in lower for w in ("offer", "ऑफर", "ऑफ़र", "settlement", "payment", "payout", "paisa", "पेमेंट", "कमाई", "lot", "लॉट"))
    wants_price = any(w in lower for w in ("bhav", "भाव", "mandi", "मंडी", "rate", "daam", "दाम", "price suggestion"))
    wants_accept_offer = any(w in lower for w in ("accept", "स्वीकार", "haan kar", "मंजूर")) and ("offer" in lower or draft.intent == "farmer_offers")
    wants_confirm_sell = any(w in lower for w in ("confirm", "post", "publish", "पब्लिश", "कर दो", "bina photo", "no photo", "बिना फोटो", "submit", "auto photo"))
    wants_help = any(w in lower for w in ("help", "kaise", "समझाओ", "कैसे", "problem", "समस्या", "kyc", "aadhaar", "आधार", "password", "पासवर्ड", "use"))

    # Continue active sell draft or route explicit sell intent cleanly (even if seller asks "buyers dikhao")
    explicit_buy = any(w in lower for w in ("kharid", "khareed", "buy", "खरीद", "chahiye", "चाहिए"))
    if not (wants_pool or explicit_buy or wants_status or wants_price or wants_help) and (
        wants_sell or draft.intent == "sell" or (req.attached_photos and not draft.intent)
    ):
        return _handle_sell_copilot(text, req, draft, current_user, db, hi, wants_confirm_sell)

    if wants_pool or draft.intent == "pool":
        return _handle_pool_copilot(text, draft, current_user, db, hi)

    if wants_accept_offer or wants_status:
        return _handle_farmer_status_copilot(text, draft, current_user, db, hi, wants_accept_offer)

    if wants_price and not wants_buy:
        return _handle_price_copilot(text, current_user, db, hi)

    if wants_buy:
        return _handle_buy_search_copilot(text, current_user, db, hi)

    # Check direct page navigation commands
    nav_reply = _handle_navigation_or_help(text, lower, req.current_path, current_user, hi)
    return nav_reply


def _listing_photo(listing: Listing) -> str:
    try:
        arr = json.loads(listing.photos_json or "[]")
        if isinstance(arr, list) and arr:
            return str(arr[0])
    except Exception:
        pass
    return resolve_default_crop_photo(listing.crop_name, listing.category)


def _listing_avail_label(listing: Listing, hi: bool) -> str:
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    avail = (listing.available_from or listing.harvest_date or today_str)[:10]
    if avail <= today_str:
        return "आज उपलब्ध" if hi else "Available Now"
    return f"{avail} से तैयार" if hi else f"Pickup from {avail}"


def _find_matching_buyers_cards(
    crop_name: str,
    desired_qty_kg: Optional[float],
    min_price_per_kg: Optional[float],
    db: Session,
    hi: bool,
) -> List[CopilotActionCard]:
    """Return active buy listings and open bulk pool orders offering >= seller's price."""
    terms = expand_crop_search_terms(crop_name)
    buy_q = (
        db.query(Listing)
        .options(joinedload(Listing.seller))
        .filter(
            Listing.listing_type == "buy",
            Listing.status == "active",
            or_(*[Listing.crop_name.ilike(f"%{t}%") for t in terms]),
        )
    )
    if min_price_per_kg is not None:
        buy_q = buy_q.filter(Listing.price_per_kg >= min_price_per_kg)

    buy_rows = buy_q.order_by(Listing.price_per_kg.desc()).all()
    if desired_qty_kg:
        exact_qty = [b for b in buy_rows if b.quantity_kg >= desired_qty_kg]
        partial_qty = [b for b in buy_rows if b.quantity_kg < desired_qty_kg]
        buy_rows = exact_qty + partial_qty

    cards: List[CopilotActionCard] = []
    for b in buy_rows[:5]:
        buyer_name = b.seller.name if b.seller else "Verified Buyer"
        district = b.seller.district if b.seller else ""
        cards.append(
            CopilotActionCard(
                title=f"Buyer: {buyer_name} — ₹{b.price_per_kg:g}/kg ({b.quantity_kg:g} kg needed)",
                subtitle=f"{b.crop_name} • {district} • Grade {b.quality_grade}",
                href=f"/listings/{b.id}",
                badge="PAYS >= YOUR RATE",
                photo_url=_listing_photo(b),
            )
        )

    # Also match open Smart Pool orders offering max_price >= seller price
    canon = canonicalize_crop(crop_name)
    pool_q = (
        db.query(PoolOrder)
        .options(joinedload(PoolOrder.buyer))
        .filter(
            PoolOrder.canonical_crop_key == canon,
            PoolOrder.status.in_(["open", "collecting_consent"]),
        )
    )
    if min_price_per_kg is not None:
        pool_q = pool_q.filter(PoolOrder.max_price_per_kg >= min_price_per_kg)
    for po in pool_q.order_by(PoolOrder.max_price_per_kg.desc()).limit(3).all():
        rem = max(0.0, round(po.required_qty_kg - po.secured_qty_kg, 2))
        if rem <= 0:
            continue
        bname = po.buyer.name if po.buyer else "Bulk Buyer"
        cards.append(
            CopilotActionCard(
                title=f"Bulk Pool Buyer: {bname} — Up to ₹{po.max_price_per_kg:g}/kg ({rem:g} kg left)",
                subtitle=f"{po.crop_name} • {po.delivery_district} • Need by {po.required_delivery_date}",
                href=f"/pool/{po.id}",
                badge="BULK POOL DEMAND",
                photo_url=resolve_default_crop_photo(po.crop_name, po.category),
            )
        )
    return cards


def _handle_sell_copilot(
    text: str,
    req: CopilotChatRequest,
    draft: CopilotDraftState,
    current_user: Optional[User],
    db: Session,
    hi: bool,
    force_submit: bool,
) -> CopilotChatResponse:
    draft.intent = "sell"

    ext_date, clean_for_nums = _extract_target_date_and_strip(text)
    if ext_date:
        draft.harvest_date = ext_date

    # Extract fields from current turn (without date digits polluting qty/price)
    matched_crop = _extract_crop_only(clean_for_nums)
    if matched_crop or re.search(r"\d", clean_for_nums):
        parsed = parse_voice_listing(clean_for_nums, language=req.language)
        if matched_crop:
            draft.crop_name = parsed["crop_name"]
            draft.category = parsed["category"]
        if parsed.get("quantity") is not None:
            draft.quantity = float(parsed["quantity"])
            draft.unit = parsed.get("unit") or draft.unit
        if parsed.get("price") is not None:
            draft.price = float(parsed["price"])
            draft.price_unit = parsed.get("price_unit") or "kg"

    # Check ton unit explicitly
    m_ton = re.search(r"(\d+(?:\.\d+)?)\s*(?:ton|tonne|टन)\b", clean_for_nums.lower())
    if m_ton:
        draft.quantity = float(m_ton.group(1)) * 1000.0
        draft.unit = "kg"

    ext_grade = _extract_grade(text)
    if ext_grade:
        draft.quality_grade = ext_grade

    if "mandi rate" in text.lower() or "मंडी भाव पर" in text.lower():
        if draft.crop_name:
            adv = suggest_crop_price(draft.crop_name, current_user.district if current_user else None, db)
            draft.price = adv["suggested_min_price_per_kg"]
            draft.price_unit = "kg"

    # Price protection advisory check
    price_warning: Optional[str] = None
    if draft.crop_name and draft.price:
        p_per_kg = price_to_per_kg(draft.price, "quintal" if draft.price_unit == "quintal" else "kg")
        adv = suggest_crop_price(draft.crop_name, current_user.district if current_user else None, db)
        if p_per_kg < adv["mandi_ref_price_per_kg"] * 0.85:
            price_warning = (
                f"सावधान: {draft.crop_name} का मंडी भाव ₹{adv['mandi_ref_price_per_kg']}/kg है, आपका रेट ₹{p_per_kg:g}/kg कम है। बेहतर मुनाफे के लिए ₹{adv['suggested_min_price_per_kg']}–₹{adv['suggested_max_price_per_kg']}/kg रखें!"
                if hi
                else f"Price Alert: Govt Mandi ref for {draft.crop_name} is ₹{adv['mandi_ref_price_per_kg']}/kg; ₹{p_per_kg:g}/kg is below market. Fair suggested range: ₹{adv['suggested_min_price_per_kg']}–₹{adv['suggested_max_price_per_kg']}/kg."
            )

    missing = []
    if not draft.crop_name:
        missing.append("फसल का नाम (जैसे आलू, टमाटर, गेहूं)" if hi else "crop name (e.g., Potato, Tomato, Wheat)")
    if not draft.quantity:
        missing.append("मात्रा (जैसे 500 kg या 5 quintal)" if hi else "quantity (e.g., 500 kg or 5 quintal)")
    if not draft.price:
        missing.append("कीमत (जैसे ₹22/kg)" if hi else "price per kg/quintal (e.g., ₹22/kg)")

    matching_buyer_cards: List[CopilotActionCard] = []
    buyer_match_note = ""
    if draft.crop_name and draft.price:
        min_p_kg = price_to_per_kg(draft.price, "quintal" if draft.price_unit == "quintal" else "kg")
        qty_in_kg = (
            to_kg(draft.quantity, "quintal" if draft.unit == "quintal" else "kg")
            if draft.quantity
            else None
        )
        matching_buyer_cards = _find_matching_buyers_cards(
            crop_name=draft.crop_name,
            desired_qty_kg=qty_in_kg,
            min_price_per_kg=min_p_kg,
            db=db,
            hi=hi,
        )
        if matching_buyer_cards:
            buyer_match_note = (
                f" अच्छी खबर: ₹{min_p_kg:g}/kg या उससे ज़्यादा दाम देने वाले {len(matching_buyer_cards)} खरीदार (Buyers) अभी मौजूद हैं!"
                if hi
                else f" Great news: {len(matching_buyer_cards)} buyer(s) ready to pay ₹{min_p_kg:g}/kg or more are shown below!"
            )

    if missing:
        reply = (
            f"जी बिल्कुल! आपकी फसल बेचने की लिस्टिंग मैं खुद बना देता हूँ। कृपया बताएं: {', '.join(missing)} (किस तारीख से pickup के लिए तैयार होगी वह भी लिख सकते हैं)।{buyer_match_note}"
            if hi
            else f"Sure! I can auto-publish your harvest listing. Please share: {', '.join(missing)} (plus pickup available date if future).{buyer_match_note}"
        )
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="sell_collect",
            draft=draft,
            cards=matching_buyer_cards,
            price_warning=price_warning,
            suggestions=(
                ["500 kg आलू 10 Dec से ₹22/kg में बेचना है", "रद्द करें (Cancel)"]
                if hi
                else ["Sell 500 kg Potato at ₹22/kg from 10 Dec", "Cancel"]
            ),
        )

    # All core numeric fields present! Check auth before auto-creating
    if not current_user:
        reply = (
            f"मैंने विवरण समझ लिया है: {draft.quantity:g} {draft.unit} {draft.crop_name} @ ₹{draft.price:g}/{draft.price_unit}।{buyer_match_note} लिस्टिंग पब्लिश करने के लिए कृपया पहले लॉगिन/रजिस्टर करें।"
            if hi
            else f"Got it: {draft.quantity:g} {draft.unit} {draft.crop_name} @ ₹{draft.price:g}/{draft.price_unit}.{buyer_match_note} Please sign in first so I can publish this live on your account."
        )
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="sell_needs_auth",
            draft=draft,
            requires_auth=True,
            navigate_to="/auth",
            price_warning=price_warning,
            cards=[
                *matching_buyer_cards,
                CopilotActionCard(
                    title="Sign In / Register to Publish",
                    subtitle=f"{draft.quantity:g} {draft.unit} {draft.crop_name} @ ₹{draft.price:g}/{draft.price_unit}",
                    href="/auth",
                    badge="Login Required",
                    photo_url=resolve_default_crop_photo(draft.crop_name, draft.category or "vegetables"),
                ),
            ],
        )

    # If user hasn't attached custom photo yet AND didn't confirm auto-photo/post, show matching buyers + ask photo/auto-photo publish
    if not draft.photos and not force_submit:
        date_txt = f" (Pickup से: {draft.harvest_date})" if draft.harvest_date else " (Pickup: आज तैयार)"
        reply = (
            f"डिटेल्स तैयार हैं: {draft.quantity:g} {draft.unit} {draft.crop_name} @ ₹{draft.price:g}/{draft.price_unit}{date_txt}।{buyer_match_note} आप अपनी असली फोटो 📷 से भेज सकते हैं या 'Auto Photo से Post करो' पर क्लिक करें!"
            if hi
            else f"Details ready: {draft.quantity:g} {draft.unit} {draft.crop_name} @ ₹{draft.price:g}/{draft.price_unit}{date_txt}.{buyer_match_note} Send your real crop photo via 📷 below, or tap 'Post with Auto Photo'!"
        )
        draft.awaiting_field = "photo"
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="sell_awaiting_photo",
            draft=draft,
            cards=matching_buyer_cards,
            price_warning=price_warning,
            suggestions=(
                ["Auto Photo से Post करो", "मंडी भाव पर सेट करो", "रद्द करें"]
                if hi
                else ["Post without photo", "Set to Mandi Fair Price", "Cancel"]
            ),
        )

    # Execute actual DB listing creation automatically!
    norm_unit = "quintal" if draft.unit == "quintal" else "kg"
    norm_punit = "quintal" if draft.price_unit == "quintal" else "kg"
    qty_kg = to_kg(draft.quantity, norm_unit)
    p_per_kg = price_to_per_kg(draft.price, norm_punit)
    min_order_kg = min(10.0, qty_kg)
    _, mandi_ref, _ = resolve_mandi_reference(draft.crop_name, db=db)
    final_photos = list(draft.photos) if draft.photos else [resolve_default_crop_photo(draft.crop_name, draft.category or "vegetables")]
    avail_date = draft.harvest_date or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    listing = Listing(
        seller_id=current_user.id,
        listing_type="sell",
        crop_name=draft.crop_name.strip(),
        category=draft.category or "vegetables",
        quality_grade=draft.quality_grade or "A",
        quantity_kg=qty_kg,
        display_unit=norm_unit,
        price_per_kg=p_per_kg,
        min_order_kg=min_order_kg,
        mandi_ref_price_per_kg=mandi_ref,
        harvest_date=avail_date,
        available_from=avail_date,
        photos_json=json.dumps(final_photos),
        description=f"Auto-listed via KisanSetu Sahayak AI by {current_user.name}",
        status="active",
    )
    db.add(listing)
    db.commit()
    db.refresh(listing)

    published_crop = listing.crop_name
    published_id = listing.id
    final_price = listing.price_per_kg
    final_qty = listing.quantity_kg
    final_date = listing.available_from

    clean_draft = CopilotDraftState()
    reply = (
        f"बधाई हो {current_user.name}! आपकी लिस्टिंग ऑटोमैटिक लाइव हो गई है: {final_qty:g} kg {published_crop} @ ₹{final_price:g}/kg (Pickup Available From: {final_date})।{buyer_match_note}"
        if hi
        else f"Success {current_user.name}! Your listing is live automatically: {final_qty:g} kg {published_crop} @ ₹{final_price:g}/kg (Pickup From: {final_date}).{buyer_match_note}"
    )
    return CopilotChatResponse(
        reply_text=reply,
        spoken_text=reply,
        detected_intent="listing_created",
        action_taken="listing_created",
        draft=clean_draft,
        navigate_to=f"/listings/{published_id}",
        price_warning=price_warning,
        cards=[
            CopilotActionCard(
                title=f"Live Listing: {published_crop} ({final_qty:g} kg)",
                subtitle=f"₹{final_price:g}/kg • Grade {listing.quality_grade} • Pickup from {final_date}",
                href=f"/listings/{published_id}",
                badge="LIVE ON MARKETPLACE",
                photo_url=final_photos[0],
                action_type="navigate",
            ),
            *matching_buyer_cards,
        ],
        suggestions=_page_help_suggestions("/buy", hi),
    )


def _handle_pool_copilot(
    text: str,
    draft: CopilotDraftState,
    current_user: Optional[User],
    db: Session,
    hi: bool,
) -> CopilotChatResponse:
    draft.intent = "pool"
    ext_date, clean_for_nums = _extract_target_date_and_strip(text)
    if ext_date:
        draft.harvest_date = ext_date

    matched_crop = _extract_crop_only(clean_for_nums)
    parsed = parse_voice_listing(clean_for_nums, language="hi" if hi else "en")
    if matched_crop:
        draft.crop_name = parsed["crop_name"]
        draft.category = parsed["category"]
    if parsed.get("quantity") is not None:
        draft.quantity = float(parsed["quantity"])
        draft.unit = parsed.get("unit") or "kg"
    if parsed.get("price") is not None:
        draft.price = float(parsed["price"])
        draft.price_unit = parsed.get("price_unit") or "kg"

    if not draft.crop_name or not draft.quantity or not draft.price:
        reply = (
            "Smart Supply Pool बनाने के लिए कृपया फसल का नाम, कुल मात्रा (जैसे 100 kg या 2 quintal), और अधिकतम बजट (जैसे ₹20/kg) लिखें या बोलें।"
            if hi
            else "To build a Smart Supply Pool, please specify crop name, total required quantity (e.g., 100 kg), and max price per kg/quintal."
        )
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="pool_collect",
            draft=draft,
            suggestions=(
                ["100 kg आलू ₹19.8/kg तक Smart Pool बनाओ", "Smart Pool पेज खोलो"]
                if hi
                else ["Create Smart Pool for 100 kg Potato at max ₹19.8/kg", "Open Smart Pool page"]
            ),
        )

    if not current_user:
        reply = (
            "Smart Supply Pool बनाने के लिए पहले लॉगिन करना आवश्यक है।"
            if hi
            else "Please sign in first to create a Smart Supply Pool order."
        )
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="pool_needs_auth",
            draft=draft,
            requires_auth=True,
            navigate_to="/auth",
            cards=[CopilotActionCard(title="Sign In to Create Pool", subtitle="Use priya@kisansetu.demo for buyer demo", href="/auth", badge="Login Required")],
        )

    qty_kg = to_kg(draft.quantity, "quintal" if draft.unit == "quintal" else "kg")
    max_p_kg = price_to_per_kg(draft.price, "quintal" if draft.price_unit == "quintal" else "kg")
    deliv_date = draft.harvest_date or (datetime.now(timezone.utc) + timedelta(days=2)).strftime("%Y-%m-%d")

    combos = compute_pool_combinations(
        db=db,
        buyer_id=current_user.id,
        crop_name=draft.crop_name,
        required_qty_kg=qty_kg,
        required_grade="A",
        max_price_per_kg=max_p_kg,
        delivery_lat=current_user.latitude,
        delivery_lng=current_user.longitude,
        delivery_district=current_user.district or "Patna",
        delivery_state=current_user.state or "Bihar",
        max_distance_km=150.0,
        required_delivery_date=deliv_date,
    )
    best = combos[0]
    if not best["allocations"]:
        reply = (
            f"{draft.crop_name} के लिए ₹{max_p_kg:g}/kg और 150 km के भीतर अभी कोई मिलान किसान उपलब्ध नहीं है। आप /pool/new पर अधिकतम कीमत या दूरी बढ़ा सकते हैं।"
            if hi
            else f"No matching farmers found for {draft.crop_name} within ₹{max_p_kg:g}/kg and 150 km. You can adjust limits at /pool/new."
        )
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="pool_no_match",
            draft=CopilotDraftState(),
            navigate_to="/pool/new",
            cards=[CopilotActionCard(title="Adjust Pool Criteria", subtitle="Open Smart Supply Pooling form", href="/pool/new", badge="Pool Tool")],
        )

    pool = PoolOrder(
        buyer_id=current_user.id,
        crop_name=draft.crop_name,
        canonical_crop_key=canonicalize_crop(draft.crop_name),
        category=draft.category or "vegetables",
        required_qty_kg=qty_kg,
        original_qty=draft.quantity,
        original_unit=draft.unit,
        max_price_per_kg=max_p_kg,
        required_grade="A",
        delivery_address=current_user.address_line or f"{current_user.district} Mandi",
        delivery_district=current_user.district or "Patna",
        delivery_state=current_user.state or "Bihar",
        delivery_lat=current_user.latitude,
        delivery_lng=current_user.longitude,
        max_distance_km=150.0,
        required_delivery_date=deliv_date,
        specifications="Created via KisanSetu Sahayak AI",
        strategy="lowest_cost",
        negotiation_enabled=True,
        weighted_avg_price_per_kg=best["weighted_avg_price_per_kg"],
        estimated_transport_cost=best["estimated_transport_cost"],
        handling_charges=best["handling_charges"],
        total_estimated_landed_cost=best["total_estimated_landed_cost"],
        status="open",
        expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
    )
    db.add(pool)
    db.flush()
    db.add(
        PoolActivityLog(
            pool_order_id=pool.id,
            audience="buyer",
            event_type="pool_created_ai",
            message=f"Sahayak AI created draft pool for {qty_kg:g} kg {draft.crop_name} matching {best['farmer_count']} farmers.",
        )
    )
    db.commit()
    db.refresh(pool)

    reply = (
        f"शानदार! मैंने {qty_kg:g} kg {draft.crop_name} का Smart Pool तैयार कर दिया है। {best['farmer_count']} सत्यापित किसान मिलकर {best['fulfillable_qty_kg']:g} kg (अनुमानित लागत ₹{best['total_estimated_landed_cost']:g}) दे सकते हैं। पूल रूम खोलकर किसानों को ऑफ़र भेजें!"
        if hi
        else f"Created Smart Pool for {qty_kg:g} kg {draft.crop_name}! {best['farmer_count']} verified farmers match {best['fulfillable_qty_kg']:g} kg (est. landed cost ₹{best['total_estimated_landed_cost']:g}). Open the Pool Room to dispatch offers."
    )
    return CopilotChatResponse(
        reply_text=reply,
        spoken_text=reply,
        detected_intent="pool_created",
        action_taken="pool_created",
        draft=CopilotDraftState(),
        navigate_to=f"/pool/{pool.id}",
        cards=[
            CopilotActionCard(
                title=f"Smart Pool Ready: {pool.crop_name} ({qty_kg:g} kg)",
                subtitle=f"Matched {best['farmer_count']} farmers • Weighted Avg ₹{best['weighted_avg_price_per_kg']}/kg",
                href=f"/pool/{pool.id}",
                badge="PROPOSED POOL",
            )
        ],
    )


def _handle_farmer_status_copilot(
    text: str,
    draft: CopilotDraftState,
    current_user: Optional[User],
    db: Session,
    hi: bool,
    wants_accept: bool,
) -> CopilotChatResponse:
    draft.intent = "farmer_offers"
    if not current_user:
        reply = (
            "अपने पूल ऑफ़र और पेमेंट/सेटलमेंट देखने के लिए कृपया पहले लॉगिन करें।"
            if hi
            else "Please sign in to check your farmer pool offers, lots, and settlement balance."
        )
        return CopilotChatResponse(
            reply_text=reply,
            spoken_text=reply,
            detected_intent="auth_required",
            draft=draft,
            requires_auth=True,
            navigate_to="/auth",
        )

    pending_offers = (
        db.query(PoolOffer)
        .filter(PoolOffer.farmer_id == current_user.id, PoolOffer.status == "pending")
        .all()
    )
    lots = db.query(FarmerLot).filter(FarmerLot.farmer_id == current_user.id).all()
    settlements = db.query(FarmerSettlement).filter(FarmerSettlement.farmer_id == current_user.id).all()
    paid_total = sum(s.net_payable_amount for s in settlements if s.status == "paid")
    eligible_total = sum(s.net_payable_amount for s in settlements if s.status == "eligible")

    if wants_accept and pending_offers:
        offer = pending_offers[0]
        reply = (
            f"सुरक्षा के लिए मैं सीधे ऑफ़र लॉक करने से पहले आपका टैब खोल रहा हूँ: {offer.requested_qty_kg:g} kg @ ₹{offer.offered_price_per_kg:g}/kg। कृपया नीचे कार्ड पर क्लिक करके Accept दबाएं।"
            if hi
            else f"For safety, please review & tap Accept on /farmer/pools for your pending offer ({offer.requested_qty_kg:g} kg @ ₹{offer.offered_price_per_kg:g}/kg)."
        )
    else:
        reply = (
            f"{current_user.name}, आपके अभी {len(pending_offers)} नए पूल ऑफ़र और {len(lots)} कन्फर्म लॉट हैं। सेटलमेंट सारांश — भुगतान हो चुका: ₹{paid_total:g}, पेआउट के लिए तैयार (Eligible): ₹{eligible_total:g}।"
            if hi
            else f"{current_user.name}, you have {len(pending_offers)} pending pool offer(s) and {len(lots)} active lot(s). Settlement summary — Paid: ₹{paid_total:g}, Eligible for payout: ₹{eligible_total:g}."
        )

    return CopilotChatResponse(
        reply_text=reply,
        spoken_text=reply,
        detected_intent="farmer_status",
        draft=draft,
        navigate_to="/farmer/pools",
        cards=[
            CopilotActionCard(
                title=f"Offers & Settlement Dashboard ({len(pending_offers)} Pending)",
                subtitle=f"Paid: ₹{paid_total:g} • Eligible: ₹{eligible_total:g}",
                href="/farmer/pools",
                badge="FARMER HUB",
            )
        ],
        suggestions=_page_help_suggestions("/farmer/pools", hi),
    )


def _handle_price_copilot(
    text: str,
    current_user: Optional[User],
    db: Session,
    hi: bool,
) -> CopilotChatResponse:
    crop = _extract_crop_only(text) or "Potato"
    adv = suggest_crop_price(crop, current_user.district if current_user else None, db)
    reply = (
        f"{adv['crop']} का आज का मंडी भाव ₹{adv['mandi_ref_price_per_kg']}/kg है (बिचौलिया अनुमान: ₹{adv['middleman_est_price_per_kg']}/kg)। सीधे बेचने का सही रेट: ₹{adv['suggested_min_price_per_kg']} से ₹{adv['suggested_max_price_per_kg']}/kg ({adv['demand_trend']} डिमांड)।"
        if hi
        else f"Today's Govt Mandi benchmark for {adv['crop']} is ₹{adv['mandi_ref_price_per_kg']}/kg (Middleman avg: ₹{adv['middleman_est_price_per_kg']}/kg). Recommended Direct Fair Rate: ₹{adv['suggested_min_price_per_kg']}–₹{adv['suggested_max_price_per_kg']}/kg ({adv['demand_trend']} demand)."
    )
    return CopilotChatResponse(
        reply_text=reply,
        spoken_text=reply,
        detected_intent="price_check",
        draft=CopilotDraftState(),
        cards=[
            CopilotActionCard(
                title=f"Sell {adv['crop']} at Fair Direct Price",
                subtitle=f"Suggested: ₹{adv['suggested_min_price_per_kg']}–₹{adv['suggested_max_price_per_kg']}/kg",
                href="/sell",
                badge="MANDI ADVISOR",
            )
        ],
        suggestions=_page_help_suggestions("/sell", hi),
    )


def _resolve_buy_budget_per_kg(
    text: str,
    parsed: dict,
    desired_qty_kg: Optional[float],
) -> tuple[Optional[float], Optional[float]]:
    """Return (max_price_per_kg, total_budget_inr) handling both unit rate and total budget."""
    raw_p = parsed.get("price")
    if raw_p is None:
        return None, None

    val = float(raw_p)
    p_unit = parsed.get("price_unit") or "kg"
    lower = text.lower()

    # Check if explicit per-unit phrase is attached around the price number
    explicit_per_unit = bool(
        re.search(
            r"(?:/|per|prati|ke\s+hisab|hisab)\s*(?:kg|kilo|kilogram|किलो|quintal|kwintal|qtl|क्विंटल)",
            lower,
        )
        or re.search(
            r"\d+(?:\.\d+)?\s*(?:₹|rs\.?|rupaye|rupey|rupay|rupees|रुपये)?\s*(?:kilo|kg|quintal|क्विंटल|किलो)\b",
            re.sub(r"^\D*\d+(?:\.\d+)?\s*(?:kg|kilo|quintal|क्विंटल|किलो)", "", lower),
        )
    )
    total_budget_hint = any(
        kw in lower for kw in ("budget", "बजट", "total", "कुल", "me chahiye", "ke andar", "within", "under")
    )

    if p_unit == "quintal":
        return price_to_per_kg(val, "quintal"), (round(price_to_per_kg(val, "quintal") * desired_qty_kg, 2) if desired_qty_kg else None)

    if not explicit_per_unit and total_budget_hint and desired_qty_kg and desired_qty_kg > 1.0:
        per_kg_from_total = round(val / desired_qty_kg, 2)
        if per_kg_from_total >= 2.0:
            return per_kg_from_total, round(val, 2)

    total_est = round(val * desired_qty_kg, 2) if desired_qty_kg else None
    return val, total_est


def _handle_buy_search_copilot(
    text: str,
    current_user: Optional[User],
    db: Session,
    hi: bool,
) -> CopilotChatResponse:
    _, clean_for_nums = _extract_target_date_and_strip(text)
    crop = _extract_crop_only(clean_for_nums)
    parsed = parse_voice_listing(clean_for_nums, language="hi" if hi else "en")
    raw_qty = parsed.get("quantity")
    desired_qty_kg = (
        to_kg(float(raw_qty), "quintal" if parsed.get("unit") == "quintal" else "kg")
        if raw_qty is not None
        else None
    )
    max_p_kg, total_budget = _resolve_buy_budget_per_kg(clean_for_nums, parsed, desired_qty_kg)

    q = db.query(Listing).options(joinedload(Listing.seller)).filter(
        Listing.listing_type == "sell",
        Listing.status == "active",
    )
    if crop:
        terms = expand_crop_search_terms(crop)
        q = q.filter(or_(*[Listing.crop_name.ilike(f"%{t}%") for t in terms]))
    if max_p_kg is not None:
        q = q.filter(Listing.price_per_kg <= max_p_kg)

    all_under_price = q.order_by(Listing.price_per_kg.asc()).all()
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    # Strictly include ONLY sellers who can fulfill the buyer's full desired quantity individually
    full_matches = []
    for lst in all_under_price:
        avail = get_available_qty_kg(lst)
        if avail <= 0:
            continue
        if desired_qty_kg is not None and avail < desired_qty_kg:
            continue
        is_up = 1 if (lst.available_from or lst.harvest_date or today_str)[:10] > today_str else 0
        full_matches.append((is_up, lst.price_per_kg, -avail, lst, avail))

    full_matches.sort(key=lambda x: (x[0], x[1], x[2]))

    # Display ALL items within budget that satisfy the requested quantity
    cards = [
        CopilotActionCard(
            title=f"{l.crop_name} — ₹{l.price_per_kg:g}/kg ({avail:g} kg available)",
            subtitle=f"{l.seller.name if l.seller else 'Verified Farmer'} ({l.seller.district if l.seller else ''}) • {_listing_avail_label(l, hi)}",
            href=f"/listings/{l.id}",
            badge="IN BUDGET • STOCK READY" if (l.available_from or today_str)[:10] <= today_str else "IN BUDGET • UPCOMING",
            photo_url=_listing_photo(l),
        )
        for (_, _, _, l, avail) in full_matches
    ]

    nav_q = f"/buy?q={crop}" if crop else "/buy"
    if cards:
        budget_info = ""
        if total_budget and desired_qty_kg and total_budget > max_p_kg:
            budget_info = (
                f" ₹{total_budget:g} बजट (अधिकतम ₹{max_p_kg:g}/kg) के भीतर"
                if hi
                else f" within ₹{total_budget:g} budget (<= ₹{max_p_kg:g}/kg)"
            )
        elif max_p_kg is not None:
            budget_info = (
                f" ₹{max_p_kg:g}/kg और उससे कम में"
                if hi
                else f" at ₹{max_p_kg:g}/kg or less"
            )
        qty_desc = f" ({desired_qty_kg:g} kg+ स्टॉक के साथ)" if (hi and desired_qty_kg) else (f" (with {desired_qty_kg:g} kg+ stock)" if desired_qty_kg else "")
        reply = (
            f"लीजिए! {crop or 'सभी उपलब्ध फसलें'}{qty_desc}{budget_info} कुल {len(cards)} सेलर/आइटम मिल गए हैं:"
            if hi
            else f"Found all {len(cards)} matching item(s) for {crop or 'all crops'}{qty_desc}{budget_info}:"
        )
    else:
        # No single seller has enough stock under budget -> trigger Smart Supply Pooling fallback option!
        pool_crop = (crop or "Potato").title()
        pool_qty = desired_qty_kg or 50.0
        pool_price = max_p_kg or 25.0
        pool_href = f"/pool/new?crop={pool_crop}&qty={pool_qty:g}&max_price={pool_price:g}"
        nav_q = pool_href

        combos = compute_pool_combinations(
            db=db,
            buyer_id=current_user.id if current_user else "__guest__",
            crop_name=pool_crop,
            required_qty_kg=pool_qty,
            required_grade="any",
            max_price_per_kg=pool_price,
            delivery_lat=current_user.latitude if current_user else None,
            delivery_lng=current_user.longitude if current_user else None,
            delivery_district=(current_user.district if current_user else None) or "Patna",
            delivery_state=(current_user.state if current_user else None) or "Bihar",
            max_distance_km=250.0,
            required_delivery_date=(datetime.now(timezone.utc) + timedelta(days=5)).strftime("%Y-%m-%d"),
        )
        best = combos[0]
        if best["allocations"]:
            reply = (
                f"कोई भी एक सेलर अकेले {pool_qty:g} kg {pool_crop} (₹{pool_price:g}/kg तक) पूरा नहीं कर सकता। इसलिए आप Smart Supply Pooling चुन सकते हैं — {best['farmer_count']} किसान मिलकर {best['fulfillable_qty_kg']:g} kg (औसत ₹{best['weighted_avg_price_per_kg']}/kg) दे सकते हैं!"
                if hi
                else f"No single seller has {pool_qty:g} kg of {pool_crop} at <= ₹{pool_price:g}/kg alone. Use Smart Supply Pooling — {best['farmer_count']} farmers can combine to supply {best['fulfillable_qty_kg']:g} kg (avg ₹{best['weighted_avg_price_per_kg']}/kg)!"
            )
            pool_subtitle = f"Combine {best['farmer_count']} farmers • {best['fulfillable_qty_kg']:g} kg matched @ avg ₹{best['weighted_avg_price_per_kg']}/kg"
        else:
            reply = (
                f"कोई भी एक सेलर अकेले {pool_qty:g} kg {pool_crop} नहीं दे पा रहा है। कृपया Smart Supply Pooling का उपयोग करें ताकि प्लेटफ़ॉर्म कई किसानों को जोड़कर आपका ऑर्डर पूरा कर सके।"
                if hi
                else f"No single seller can fulfill {pool_qty:g} kg of {pool_crop} within your criteria. Open Smart Supply Pooling to combine multiple farmers automatically."
            )
            pool_subtitle = f"Pool multiple farmers for {pool_qty:g} kg {pool_crop} <= ₹{pool_price:g}/kg"

        cards.append(
            CopilotActionCard(
                title=f"Start Smart Supply Pool: {pool_crop} ({pool_qty:g} kg)",
                subtitle=pool_subtitle,
                href=pool_href,
                badge="SMART SUPPLY POOLING",
                photo_url=resolve_default_crop_photo(pool_crop),
                action_type="navigate",
            )
        )

    return CopilotChatResponse(
        reply_text=reply,
        spoken_text=reply,
        detected_intent="buy_search",
        draft=CopilotDraftState(),
        navigate_to=nav_q,
        cards=cards,
        suggestions=_page_help_suggestions("/buy" if full_matches else "/pool/new", hi),
    )


def _handle_navigation_or_help(
    text: str,
    lower: str,
    current_path: str,
    current_user: Optional[User],
    hi: bool,
) -> CopilotChatResponse:
    route_map = [
        (("sell", "बेच", "लिस्टिंग"), "/sell", "Sell Harvest Form" if not hi else "फसल बेचने का पेज"),
        (("buy", "खरीद", "market", "बाज़ार"), "/buy", "Buy Marketplace" if not hi else "फसल बाज़ार पेज"),
        (("pool", "पूल"), "/pool/new", "Smart Supply Pool" if not hi else "स्मार्ट सप्लाई पूल पेज"),
        (("farmer", "offer", "लॉट", "lot", "settlement"), "/farmer/pools", "Farmer Offers & Lots" if not hi else "किसान ऑफर व सेटलमेंट"),
        (("chat", "चैट", "बात"), "/chats", "Chats & Deals" if not hi else "चैट व सौदा"),
        (("admin", "एडमिन"), "/admin", "Admin Command Center" if not hi else "एडमिन कंट्रोल सेंटर"),
        (("auth", "login", "register", "kyc", "aadhaar", "password", "पासवर्ड", "लॉगिन", "आधार"), "/auth", "Login & Verification" if not hi else "लॉगिन व आधार KYC पेज"),
        (("home", "dashboard", "होम"), "/", "Home Dashboard" if not hi else "होम डैशबोर्ड"),
    ]
    for keywords, href, label in route_map:
        if any(k in lower for k in keywords) and not any(x in lower for x in ("kaise", "समझाओ", "problem")):
            reply = (
                f"मैं आपको {label} पर ले जा रहा हूँ। वहां पहुंचने पर कोई भी मदद चाहिए तो मुझे बोलें या लिखें!"
                if hi
                else f"Opening {label} for you. Ask or speak anytime if you need help on that screen!"
            )
            return CopilotChatResponse(
                reply_text=reply,
                spoken_text=reply,
                detected_intent="navigate",
                draft=CopilotDraftState(),
                navigate_to=href,
                cards=[CopilotActionCard(title=f"Open {label}", subtitle=f"Route: {href}", href=href, badge="NAVIGATION")],
                suggestions=_page_help_suggestions(href, hi),
            )

    if any(k in lower for k in ("aadhaar", "आधार", "kyc", "ocr")):
        reply = (
            "रजिस्ट्रेशन में 12-अंकों का सही आधार नंबर (Verhoeff जांच) और वही आधार कार्ड फोटो अपलोड करें जिस पर वही नंबर साफ लिखा हो — हमारा OCR सिस्टम सुरक्षा के लिए नंबर और फोटो को मिलाता है।"
            if hi
            else "During registration, enter your valid 12-digit Aadhaar number (Verhoeff checked) and upload a clear photo showing the matching Aadhaar number for OCR safety."
        )
    elif any(k in lower for k in ("password", "पासवर्ड", "otp")):
        reply = (
            "मजबूत पासवर्ड में 8+ अक्षर, बड़ा अक्षर (A-Z), छोटा अक्षर (a-z), अंक (0-9) और विशेष चिन्ह (@#$!) जरूरी है। पासवर्ड भूलने पर Login पेज पर 'Forgot Password' से OTP द्वारा नया पासवर्ड बना सकते हैं।"
            if hi
            else "Strong passwords require 8+ chars with uppercase, lowercase, digit, and special character. Use 'Forgot Password' on /auth with OTP to reset anytime."
        )
    else:
        reply = (
            f"नमस्ते{' ' + current_user.name if current_user else ''}! मैं किसानसेतु सहायक AI हूँ। आप मुझसे बोलकर (🎤), लिखकर (⌨️) या फोटो (📷) भेजकर ये काम सीधे करा सकते हैं:\n• फसल बेचना: \"500 kg आलू 10 Dec तक ₹22/kg में बेचना है\" + फोटो\n• सस्ती फसल खोजना या Smart Pool बनाना\n• अपने ऑफ़र, डिलीवरी व सेटलमेंट की जानकारी लेना"
            if hi
            else f"Hello{' ' + current_user.name if current_user else ''}! I'm KisanSetu Sahayak AI. Speak (🎤), type (⌨️), or send a photo (📷) and I will handle everything automatically — publishing sell listings, finding verified buyers/sellers, creating Smart Pools, or tracking your settlements."
        )

    return CopilotChatResponse(
        reply_text=reply,
        spoken_text=reply.replace("\n", " "),
        detected_intent="assistant_guide",
        draft=CopilotDraftState(),
        suggestions=_page_help_suggestions(current_path, hi),
    )
