# KisanSetu — Code & Judge Q&A Viva Guide (`ppt/VIVA_CODE_GUIDE.md`)

> **Purpose:** Agar hackathon judge basic code, language choice, architecture, ya database/API working pooch lein, toh ye exact simple explanation aur file references bolne ke liye hain.

---

## 1. Platform Mein Kaun-Kaun Si Languages Aur Tools Use Hue Hain?

| Layer | Folder | Programming Language | Main Frameworks / Libraries | Kaam Kya Hai? |
| :--- | :--- | :--- | :--- | :--- |
| **User Frontend (Web + PWA)** | `frontend/` | **TypeScript**, TSX (React), HTML5, CSS3 | **Next.js `15.5.29`**, React `19.1.10`, Tailwind CSS, `i18next`, Web Speech API | Mobile-first farmer/buyer UI, 12+ languages, Voice Mic/Speaker, GPS, Sahayak AI Drawer, Live Chat |
| **External Admin Portal** | `admin-portal/` | **TypeScript**, TSX (React), CSS3 | **Next.js `15.5.29`**, React `19.1.10`, Tailwind CSS, Lucide Icons | Isolated Admin Command Center (2FA OTP, KYC inspection, IP/Device telemetry, Pool/Dispute control) |
| **Backend API & AI Engine** | `backend/` | **Python `3.11+`** | **FastAPI**, Uvicorn, Pydantic v2, WebSockets, SQLAlchemy | REST APIs, real-time WebSocket chat, Smart Pooling matcher, Sahayak AI NLP, Escrow/Settlement logic |
| **Database** | `backend/` | **SQL** (via SQLAlchemy ORM) | **SQLite** (local/demo) / **PostgreSQL** (`psycopg2-binary` via `DATABASE_URL`) | Users, Private KYC Vault, Crop Listings, Chats, Deals, Logistics, Pools, Farmer Lots, Audit Logs |
| **AI / OCR / Media** | `backend/` | **Python** | **RapidOCR (`rapidocr-onnxruntime`)**, **Pillow (PIL)** | Aadhaar photo OCR verification, magic-byte security check, auto-resize (`1024px`), HD crop `.jpg` serving |
| **Auth & Security** | `backend/` | **Python** | `python-jose` (JWT), `bcrypt`, Verhoeff algorithm | Strong password hashing, 6-digit OTP, Scoped Admin JWT + revocation, rate limiting |
| **Cloud & CI/CD** | Root | YAML / JSON | **Vercel** (Frontends), **Render** (Backend), **GitHub** (`main`) | Live hosting; har `git push` par auto-build aur auto-deploy |

---

## 2. Basic Code Structure (Agar Judge Folder/Code Samjhane ko Bolein)

### A. Backend Kaise Kaam Karta Hai? (`backend/app/`)
1. **Entry Point (`main.py`):**
   - `FastAPI` app start hota hai, database tables create/migrate karta hai (`lifespan`), security headers lagata hai (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, admin routes par `X-Frame-Options: DENY`), aur **sirf `uploads/public_media/`** ko `/media` par serve karta hai (`private_kyc/` kabhi public nahi hota).
   - `CORSMiddleware` Vercel frontend aur admin portal domains ko allow karta hai.
2. **Database Models (`models/`):**
   - `user.py`: `User` (public trust score, ratings, IP/device telemetry) + `UserKycPrivate` (alag private table jismein Aadhaar hash, masked Aadhaar, Aadhaar photo path, aur private phone rehta hai) + `OtpCode`.
   - `listing.py`: `Listing` (hamesha `kg` aur `₹/kg` mein store hota hai, `reserved_qty_kg`, `available_from`, `mandi_ref_price_per_kg`) + `MandiPrice`.
   - `trade.py`: `Chat`, `Message`, `Deal`, `Logistics`, `Rating`.
   - `pooling.py`: `PoolOrder`, `PoolOffer`, `FarmerLot`, `LotDispute`, `PaymentTransaction`, `FarmerSettlement`, `AuditLog`.
3. **API Routers (`routers/`):**
   - `auth.py`: Send OTP, Verify OTP, Register (with Aadhaar OCR + telemetry), Login (with 10-attempt brute-force lockout).
   - `listings.py`: Search & unit-normalized crop listing create/filter (`available_now` vs `upcoming`).
   - `chats.py`: REST chat + real-time `@router.websocket("/ws/chats/{chat_id}")` (JWT-verified, checks `sender.is_active`).
   - `pooling.py` & `lots_payments.py`: Smart Supply Pooling consent offers, auto-replacement (`pool_lifecycle.py`), direct chat unlock on accepted offers, lot delivery & independent farmer settlements.
   - `ai.py` + `services/ai_copilot.py`: Multi-turn voice/text/photo assistant (`Sahayak`), two-way Buyer↔Seller matching, Mandi Fair Price Advisor.
   - `admin.py` + `services/admin_security.py`: Dedicated 2FA OTP login, scoped JWT (`aud="kisansetu-admin"`), `jti` logout revocation, KYC photo proxy, user suspend/activate, dispute resolution.

### B. Frontend Kaise Kaam Karta Hai? (`frontend/src/`)
1. **API Layer (`lib/api.ts`):**
   - Saare backend calls `apiFetch()` se jaate hain jo `localStorage` se JWT token `Authorization: Bearer <token>` header mein bhejta hai, aur Render free-tier cold start par `GET` auto-retry karta hai.
   - `WS_BASE_URL` automatically `https://` backend URL ko `wss://` WebSocket URL mein convert karta hai.
2. **App Router Pages (`app/`):**
   - `app/page.tsx`: Main Dashboard — greeting, live **Smart Supply Pooling Offer Alert** (Accept Full / Kam Quantity Partial / Reject + direct Chat with Buyer), Own ID Card & Trust Score, recent chats.
   - `app/buy/page.tsx`: Marketplace with `Kg ↔ Quintal` toggle, availability filter, `🔊 Read Aloud`, `🎤 Mic` search, Transparent Pricing Proof Bar.
   - `app/sell/page.tsx`: Crop listing form with `🎤 Voice-to-Form`, auto HD crop photo preview, AI Fair Price Advisor, pickup availability date.
   - `app/pool/new` & `app/pool/[poolId]`: Multi-farmer Smart Supply Pooling tracker (`Chat with Seller` on accepted offers, independent Farmer Lots, sandbox payment summary).
   - `app/farmer/pools`: Farmer incoming pool offers, lot delivery update, and settlement dashboard.
   - `components/SahayakAiAssistant.tsx`: Floating 3D Robot FAB across all pages.

---

## 3. Top 10 Judge Viva Questions & Ready Answers

1. **Q: Backend aur Frontend mein kaun si language use ki hai aur kyun?**  
   - **Answer:** Frontend mein **TypeScript + Next.js (React)** use kiya hai taaki strict type safety, fast mobile-first PWA UI, aur SSR/static routing mile. Backend mein **Python + FastAPI** use kiya hai kyunki Python async WebSockets, AI/NLP parsing, Pillow image processing, aur RapidOCR ke liye best hai, aur FastAPI automatic Pydantic validation + Swagger docs deta hai.
2. **Q: Farmer Aadhaar aur Phone privacy kaise protect hoti hai?**  
   - **Answer:** Zero-Leak architecture (`user_kyc_private` alag table hai). Public endpoints (`build_user_public`) sirf `is_aadhaar_verified: true/false` aur `trust_score` bhejte hain. Aadhaar number 12-digit **Verhoeff checksum** aur **RapidOCR** se verify hota hai aur hashed/masked form mein private storage mein rehta hai (`uploads/private_kyc/` kabhi static mount nahi hota).
3. **Q: Kg aur Quintal unit mismatch kaise handle hota hai?**  
   - **Answer:** Database mein single source of truth **`kg`** hai (`1 Quintal = 100 kg`). Chahe farmer Quintal mein list kare ya buyer Kg mein search kare, `pricing_units.py` aur `pool_matcher.py` sab kuch `kg` mein normalize karke match aur convert karte hain.
4. **Q: Smart Supply Pooling kaise kaam karta hai?**  
   - **Answer:** Jab ek akela seller buyer ki bulk quantity poori nahi kar paata, `compute_pool_combinations()` multiple farmers ko **3 strategies** (`lowest_cost`, `closest`, `fastest`) mein combine karta hai. Har farmer ko Dashboard par live notification jaati hai (**Accept / Partial / Reject**). Kisi ke reject ya partial karne par `trigger_automatic_replacement()` turant backup farmers (aur extra stock wale accepted sellers) ko auto-offer bhejta hai.
5. **Q: Chat real-time kaise chalta hai?**  
   - **Answer:** FastAPI WebSockets (`ws/chats/{chat_id}`) + `ConnectionManager` room broadcast use hota hai. Connection se pehle JWT verify hota hai, participant check hota hai, aur suspended users (`is_active == False`) ko close code `1008` par block kiya jaata hai.
6. **Q: Low-literacy farmers ke liye kya accessibility hai?**  
   - **Answer:** 12+ Indian languages (`i18next`), har card aur screen par **`🔊 Read Aloud`** (`SpeechSynthesis`), Search/Sell/Chat/AI Copilot par **`🎤 Voice Mic`** (`SpeechRecognition`), aur floating **Sahayak AI Robot** jo bolkar listing create kar deta hai.
7. **Q: Admin Panel main website ke andar kyun nahi rakha?**  
   - **Answer:** Industry-grade security isolation ke liye `admin-portal/` ek bilkul alag Next.js app hai (alag port/domain), jismein **2FA OTP login**, **45-min scoped Admin JWT (`aud="kisansetu-admin"`)**, logout `jti` revocation, 5-attempt lockout, aur `X-Frame-Options: DENY` enforced hai.
8. **Q: Database kaun sa use hua hai?**  
   - **Answer:** **SQLAlchemy ORM** ke saath **PostgreSQL** (`DATABASE_URL` env var se) aur local/demo offline safety ke liye automatic **SQLite** fallback.
9. **Q: Kya payment gateway real paise kaat ta hai?**  
   - **Answer:** Nahi, ye explicitly **`SandboxMockPaymentProvider`** (`is_simulated=True`) hai jo hackathon demo ke liye transparent lot-wise settlement, fee breakup, aur HMAC webhook deduplication dikhata hai.
10. **Q: Mobile App ke liye kya plan hai?**  
    - **Answer:** Frontend already installable **Mobile PWA** (`manifest.webmanifest`) hai, aur same live FastAPI backend API ko **Capacitor / TWA** (Android `.apk`) ya React Native app ke saath bina backend badle connect kiya ja sakta hai.
