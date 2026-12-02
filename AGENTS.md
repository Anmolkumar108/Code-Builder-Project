# KisanSetu — Master Project Blueprint (`AGENTS.md`)

> **Single Source of Truth for all 5 team members and their Antigravity AI assistants.**
> Every Antigravity agent opening this repository MUST follow these rules, boundaries, and contracts.

---

## 1. Project Overview

- **Platform Name:** **KisanSetu** (*Smart Agriculture — Farmer-to-Market Direct Platform*)
- **Mission:** Connect farmers directly to buyers, cutting out middlemen with **100% transparent pricing**, **privacy-first Aadhaar trust verification**, **dual voice accessibility for low-literacy farmers**, and **integrated logistics support**.
- **Target Outcome:** Industry-grade, mobile-first web application + live hackathon stage demo.

---

## 2. Final Locked Tech Stack

- **Frontend (`frontend/`):** Next.js (App Router, TypeScript) + Tailwind CSS (Mobile-First PWA layout) + `i18next` (12+ Indian languages) + Web Speech API (`SpeechRecognition` Mic + `SpeechSynthesis` Read-Aloud) + Browser Geolocation + OpenStreetMap Nominatim reverse geocoding.
- **Backend (`backend/`):** Python 3.11+ with **FastAPI** + **WebSockets** + **SQLAlchemy** + **Pydantic v2** + JWT Auth (`python-jose` / `passlib`).
- **Database:** **PostgreSQL** (shared cloud DB via `DATABASE_URL`) with automatic **SQLite** local fallback (`sqlite:///./kisansetu.db`) for zero-config dev and offline stage demo safety.
- **Testing (`tests/`):** **Pytest** (API, privacy, unit conversion, business logic) + **Playwright** (End-to-End UI user journey).

---

## 3. Team Roles & Strict Ownership Boundaries

**CRITICAL RULE FOR ALL AGENTS:** Never edit files outside your assigned member's folder unless Member 1 (Architect) explicitly approves or asks you to integrate.

| Member | Role | Assigned Skill | Owned Directories (Edit Allowed) | Forbidden (Do Not Modify Directly) |
| :--- | :--- | :--- | :--- | :--- |
| **Member 1** | **Platform Architect & Integrator** | `architect-lead` | Root configs, `docs/`, `.agents/`, cross-module integration & PR merges | — |
| **Member 2** | **Backend Developer** | `backend-dev` | `backend/` | `frontend/`, `tests/`, `ppt/` |
| **Member 3** | **Frontend Developer** | `frontend-dev` | `frontend/` | `backend/`, `tests/`, `ppt/` |
| **Member 4** | **QA & Testing Engineer** | `qa-testing` | `tests/` (may report bugs in `docs/BUGS.md`) | Production code in `backend/` or `frontend/` |
| **Member 5** | **PPT, Pitch & Demo Lead** | `ppt-pitch` | `ppt/`, `docs/DEMO_SCRIPT.md` | `backend/`, `frontend/`, `tests/` |

---

## 4. Non-Negotiable Core Laws (Must Never Be Violated)

1. **Zero-Leak Privacy Law (Aadhaar & Phone):**
   - Aadhaar number (validated via 12-digit Verhoeff checksum), Aadhaar card image, and user phone number MUST be stored in private storage (`user_kyc_private`) and NEVER returned in public/marketplace/chat API responses.
   - Public endpoints may ONLY expose `is_aadhaar_verified: boolean`, `masked_aadhaar` (only to the account owner on `/api/users/me`), and `trust_score`.
   - Call button in chat uses masked/in-app call signaling (`POST /api/chats/{id}/call-request`), never raw phone exposure without explicit consent.
2. **Kg ↔ Quintal Standardization:**
   - All quantities and prices in the database and API logic are normalized to **`kg`** (`1 Quintal = 100 Kg`).
   - UI allows users to input or filter in either `kg` or `quintal`, and automatically converts (`price_per_quintal = price_per_kg * 100`).
3. **All-India Multilingual & Dual Voice Accessibility:**
   - Language switcher must translate the **entire UI** across 12+ Indian languages (`en`, `hi`, `bn`, `mr`, `te`, `ta`, `gu`, `pa`, `kn`, `ml`, `or`, `ur`).
   - **Mic (🎤 Speech-to-Text):** Available on Search bar, Sell form (voice-to-form parser), and Chatbox.
   - **Speaker (🔊 Text-to-Speech Read-Aloud):** Available on every product card, sell option, and key screen so low-literacy farmers can listen in their selected language.
4. **Auto-Updated Trust & Rating Ledger:**
   - Completing a deal in chat unlocks Buyer Rating (`1–5 stars`).
   - Submitting a rating automatically updates the seller's `total_sold_kg`, `total_deals`, `avg_rating`, and `trust_score` (0–100) visible on both their Own ID card and Public Trust Profile.
5. **Prize-Winning Pillars:**
   - **Transparent Pricing Bar:** Show Middleman Avg vs Govt Mandi Rate vs Direct Deal Rate on every listing.
   - **AI Fair Price Advisor:** Suggest fair min–max rate during crop listing.
   - **Integrated Logistics Support:** Distance calculation (from GPS coords), vehicle options (`Auto`, `Tata Ace`, `Mini Truck`), fare estimate, and delivery status tracking.

---

## 5. Mandatory Reference Documents (Read Before Coding)

Before designing or modifying any endpoint, screen, test, or slide, read the relevant blueprint file:
- **Screen-by-Screen Product Spec:** `docs/PRODUCT_FLOW.md`
- **Database Tables & Privacy Spec:** `docs/DATABASE_SCHEMA.md`
- **Shared JSON API & WebSocket Contract:** `docs/API_CONTRACT.md`
- **Stage Demo & Seed Personas:** `docs/DEMO_SCRIPT.md`
