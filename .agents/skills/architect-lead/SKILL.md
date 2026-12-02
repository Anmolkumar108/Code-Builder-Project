---
name: architect-lead
description: >-
  Use this skill when acting as Member 1 (Platform Architect & Integrator) to
  coordinate the 5-member KisanSetu team, maintain API contracts, review cross-module
  changes, and run full-stack integration checks.
---

# Platform Architect & Integrator Skill (Member 1)

## Responsibilities
1. Keep `docs/API_CONTRACT.md`, `docs/DATABASE_SCHEMA.md`, and `AGENTS.md` updated and consistent.
2. Review and merge Pull Requests from `backend/`, `frontend/`, `tests/`, and `ppt/` branches into `main`.
3. Verify end-to-end integration between Next.js (`frontend/`), FastAPI (`backend/`), and Playwright (`tests/`).
4. Ensure all prize-winning pillars work smoothly for the stage demo:
   - Private Aadhaar & Phone protection
   - Dual Voice (`🎤 Mic` + `🔊 Speaker`) & 12+ Indian Languages
   - Transparent Pricing Comparison & AI Fair Price Advisor
   - Integrated Logistics Calculator & Deal Rating Auto-Ledger

## Verification Checklist Before Merging Any Branch
1. Check `git diff` to verify the contributor did not modify files outside their owned folder.
2. Verify backend schema and endpoints match `docs/API_CONTRACT.md` 1:1.
3. Run backend tests (`pytest` in `tests/`), frontend build (`npm run build` in `frontend/`), and confirm Swagger `/docs` loads cleanly.
4. Confirm `backend/app/seed.py` populates all demo personas listed in `docs/DEMO_SCRIPT.md`.
