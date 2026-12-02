---
name: backend-dev
description: >-
  Use this skill when acting as Member 2 (Backend Developer) to design, implement,
  or debug the Python FastAPI backend, SQLAlchemy database models, Aadhaar Verhoeff
  validation, WebSocket chat, deal locking, logistics, and rating ledger inside backend/.
---

# Backend Developer Skill (Member 2)

## Pre-Flight Steps
1. Read `AGENTS.md` (root) and `backend/AGENTS.md`.
2. Read `docs/DATABASE_SCHEMA.md` and `docs/API_CONTRACT.md` completely before creating or editing any endpoint or schema.
3. Edit ONLY files inside `backend/`. Never touch `frontend/`, `tests/`, or `ppt/`.

## Implementation Order
1. **Core Config & DB (`backend/app/core/`, `backend/app/db.py`):**
   - Support PostgreSQL via `DATABASE_URL` with automatic SQLite fallback (`sqlite:///./kisansetu.db`).
   - JWT authentication + bcrypt password hashing.
2. **Models (`backend/app/models/`):**
   - Implement all 8 tables from `docs/DATABASE_SCHEMA.md`, keeping `user_kyc_private` strictly separated from `users`.
3. **Security & Helpers (`backend/app/services/`):**
   - Verhoeff 12-digit Aadhaar checksum validator + masking (`XXXX-XXXX-1234`).
   - Kg ↔ Quintal normalization (`1 quintal = 100 kg`).
   - Haversine GPS distance calculator for logistics fare estimation.
   - AI Fair Price + Voice-to-Form text parser endpoint (`POST /api/ai/parse-voice-listing`).
4. **Routers (`backend/app/routers/`):**
   - `auth.py`, `users.py`, `listings.py`, `prices.py`, `chats.py` (REST + WebSocket), `deals.py`, `logistics.py`, `ratings.py`.
5. **Seed Script (`backend/app/seed.py`):**
   - Idempotent script seeding realistic Indian farmers, buyers, listings, deals, and ratings.

## Self-Verification
- Start FastAPI (`uvicorn app.main:app --reload`) and verify `http://localhost:8000/docs` opens with zero import errors.
- Confirm public user payloads NEVER expose `phone`, `aadhaar_number`, `masked_aadhaar`, or `aadhaar_photo_url`.
