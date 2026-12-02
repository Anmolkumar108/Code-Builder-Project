---
name: frontend-dev
description: >-
  Use this skill when acting as Member 3 (Frontend Developer) to build or update
  the Next.js mobile-first UI, 12+ Indian language i18n engine, Web Speech Mic/Speaker
  accessibility, GPS auto-location, chatbox, and logistics tracker inside frontend/.
---

# Frontend Developer Skill (Member 3)

## Pre-Flight Steps
1. Read `AGENTS.md` (root) and `frontend/AGENTS.md`.
2. Read `docs/PRODUCT_FLOW.md` and `docs/API_CONTRACT.md` so every UI screen and API payload matches the backend 1:1.
3. Edit ONLY files inside `frontend/`. Never touch `backend/`, `tests/`, or `ppt/`.

## Key UI & UX Mandates
1. **Mobile-First Responsive App Shell:** Design clean, high-contrast, farmer-friendly cards with large touch targets (`min-h-12`), clear icons, and responsive desktop view.
2. **All-India Language Switcher (`12+ Languages`):**
   - Every visible label, button, placeholder, and status badge must use the centralized translation hook/dictionary.
3. **Dual Voice Accessibility Everywhere:**
   - **🎤 Mic Button (`SpeechRecognition`):** On Search bar, Sell form (calls voice-to-form parser), and Chat input.
   - **🔊 Speaker Button (`SpeechSynthesis`):** On every Product Card, Listing Detail, and Sell option so illiterate farmers can tap and hear details read aloud in their chosen language.
4. **Screen Sequence:**
   - `/auth` (Register with GPS Auto-Detect + Private Aadhaar Upload & Login)
   - `/` (Dashboard: Header with Photo + Name + Language Switcher, `Buy` / `Sell` cards, `Own ID` Ledger Card)
   - `/buy` (E-Commerce Home + Search Bar + Requirement Popup asking Crop, Qty, Kg/Quintal, Price)
   - `/listings/[id]` (Seller Public Trust Profile, History, Ratings, Capacity, Min Order, Transparent Price Proof Bar, Connect CTA)
   - `/sell` (Post Crop form + Voice Fill + AI Fair Price Advisor + Multiple Photos)
   - `/chat/[chatId]` (Chatbox + Masked Call UI + Mic + Translate + Send Offer/Lock Deal + Logistics Booking & Rating Popup)

## Self-Verification
- Run `npm run lint` and `npm run build` inside `frontend/` after edits.
- Verify no hardcoded English-only strings break the language switcher.
