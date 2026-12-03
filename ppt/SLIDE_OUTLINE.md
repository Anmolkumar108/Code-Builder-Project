# KisanSetu — Hackathon Presentation & Tech Stack Blueprint (`ppt/SLIDE_OUTLINE.md`)

> **Deck File:** [KisanSetu_Hackathon_Presentation.pptx](./KisanSetu_Hackathon_Presentation.pptx) (12 Slides with Speaker Notes)  
> **Code & Viva Defense Guide:** [VIVA_CODE_GUIDE.md](./VIVA_CODE_GUIDE.md)

---

## Complete 12-Slide Winning Structure

1. **Slide 1 — Title Slide:**  
   **KisanSetu — *Seedha Khet Se Bazaar Tak***  
   Smart Agriculture Direct Farmer-to-Market Platform (Web App + Mobile PWA + Isolated Admin Portal)
2. **Slide 2 — Problem Statement:**  
   Farmers lose **30–45%** income to middlemen; retail buyers overpay; rural literacy & 12+ language barriers block existing agri-apps; bulk buyers cannot pool crops reliably across small farmers; zero trust without KYC or deal history.
3. **Slide 3 — Our Solution (KisanSetu Ecosystem):**  
   Direct Farm-to-Market platform with 3 isolated apps: **User Marketplace & Sahayak AI (`frontend/`)**, **FastAPI Real-Time Engine (`backend/`)**, and **External Enterprise Admin Command Center (`admin-portal/`)**.
4. **Slide 4 — Frontend Tech Stack (Languages & Libraries):**  
   - **Languages:** TypeScript (`^5.8.3`), React TSX/JSX, HTML5, CSS3  
   - **Frameworks & UI:** Next.js `15.5.29` (App Router + PWA `manifest.webmanifest`), React `19.1.10`, Tailwind CSS `3.4.17`, Lucide Icons  
   - **Multilingual & Voice:** `i18next` + `react-i18next` (12+ Indian languages), Web Speech API (`SpeechRecognition` Mic + `SpeechSynthesis` Speaker), Browser Geolocation + OpenStreetMap Nominatim
5. **Slide 5 — Backend Tech Stack (Languages, AI, OCR & DB):**  
   - **Language:** Python `3.11+`  
   - **API & Real-Time:** FastAPI (`>=0.115`), Uvicorn ASGI, Pydantic v2, WebSockets (`wss://`)  
   - **Database:** SQLAlchemy `2.0+` ORM with PostgreSQL (`psycopg2-binary`) + zero-config SQLite fallback  
   - **AI & Vision:** RapidOCR (`rapidocr-onnxruntime`) for Aadhaar OCR, Pillow (magic-byte image check + 1024px resize + HD crop assets), Sahayak AI Copilot (Hinglish/Hindi NLP parser + Two-Way matching)
6. **Slide 6 — System Architecture Diagram (How Everything Connects):**  
   Browser/PWA (`Vercel`) ⇄ HTTPS REST & `WSS` WebSockets ⇄ FastAPI Backend (`Render`) ⇄ SQLAlchemy DB + `public_media` (Crop Photos) / `private_kyc` (Isolated Vault) ⇄ External Admin Portal (`Vercel`, 2FA JWT).
7. **Slide 7 — Core Code Walkthrough (How Key Features Work Under the Hood):**  
   - API routing (`frontend/src/lib/api.ts` → `backend/app/routers/*.py`)  
   - Unit normalization (`kg` ↔ `quintal` in `pricing_units.py` & `pool_matcher.py`)  
   - Real-time chat (`ConnectionManager` WebSockets in `chats.py`)  
   - Smart Supply Pooling (`compute_pool_combinations`, `trigger_automatic_replacement`, `db.flush()` atomic reservation)
8. **Slide 8 — Key Innovation 1: Sahayak AI Copilot & Crop HD Visuals:**  
   Global 3D Robot FAB across every tab (`SahayakAiAssistant.tsx`), voice/text/photo auto-listing, Smart Mandi Price Guardrail, Two-Way Buyer↔Seller matching, automatic stock guard + pool fallback, auto-matched 13 HD `.jpg` crop photos, pickup date tracking (`available_from`).
9. **Slide 9 — Key Innovation 2: Smart Supply Pooling & Lot-Wise Settlement:**  
   Multi-farmer consent (`lowest_cost`, `closest`, `fastest`), Dashboard live alert banner (`Accept Full`, `Kam Quantity / Partial`, `Reject` + auto re-offer to new & remaining-stock accepted sellers), `💬 Chat with Seller/Buyer` unlock on accept, Sandbox payment summary & independent lot-wise quality verification.
10. **Slide 10 — Key Innovation 3: Privacy-First Security & External Admin Portal:**  
    - Verhoeff 12-digit checksum + RapidOCR Aadhaar card check; raw Aadhaar, KYC image, phone, IP & device telemetry NEVER leaked on public endpoints  
    - Isolated External Admin Portal (`admin-portal/`): 2FA OTP login, scoped 45-min Admin JWT (`aud="kisansetu-admin"`), JTI revocation, 5-attempt lockout, brute-force throttling, PIL image verification, security headers (`X-Frame-Options: DENY`, `nosniff`, `no-referrer`)
11. **Slide 11 — Transparent Economics, Testing & Live Cloud Deployment:**  
    - Farmer earns **+30–45%** more vs middleman (`Middleman vs Mandi vs Direct Price Proof Bar`)  
    - Tested via Pytest/`TestClient` security & pooling suites, ESLint, `next build`, and deployed live on **Vercel + Render** (`main` CI/CD auto-deploy)
12. **Slide 12 — Business Model, Mobile Roadmap & Live Demo:**  
    1.5% platform / logistics coordination fee on verified bulk deals; Mobile PWA live today + Capacitor/TWA Android `.apk` roadmap using the exact same FastAPI backend.
