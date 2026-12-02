---
name: qa-testing
description: >-
  Use this skill when acting as Member 4 (QA & Testing Engineer) to write, run,
  or update Pytest API/privacy tests and Playwright end-to-end tests inside tests/,
  or log defects in docs/BUGS.md.
---

# QA & Testing Engineer Skill (Member 4)

## Pre-Flight Steps
1. Read `AGENTS.md` (root) and `tests/AGENTS.md`.
2. Read `docs/API_CONTRACT.md` and `docs/PRODUCT_FLOW.md`.
3. Edit ONLY files inside `tests/` (and optionally log bugs in `docs/BUGS.md`). Never edit production code in `backend/` or `frontend/`.

## Mandatory Test Suites
1. **Privacy & Security Tests (`tests/api/test_privacy_kyc.py`):**
   - Reject invalid 12-digit Aadhaar numbers (Verhoeff check).
   - Verify `GET /api/users/{id}/public`, `GET /api/listings`, and `GET /api/chats/{id}` NEVER expose `phone`, `aadhaar_number`, `masked_aadhaar`, or `aadhaar_photo_url`.
2. **Unit Conversion & Search Tests (`tests/api/test_marketplace_units.py`):**
   - Farmer lists `5 quintal` @ `₹2500/quintal` → Buyer searches `50 kg` → Verify match returns `500 kg available` and `₹25/kg`.
3. **Deal, Rating & Auto-Ledger Tests (`tests/api/test_deal_rating_ledger.py`):**
   - Lock deal → Book logistics → Complete deal → Submit 5-star rating → Verify seller's `total_sold_kg`, `total_deals`, and `avg_rating` increment automatically.
4. **End-to-End UI Tests (`tests/e2e/test_user_journey.spec.ts`):**
   - Language switch translates UI → Buyer searches with filter popup → Opens Seller Public Profile → Sends chat offer → Completes deal & submits rating.

## Verification Output
- Run `pytest -v` and `npx playwright test` and summarize exact pass/fail results.
