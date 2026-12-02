# Team Workflow & Engineering Rules

1. **Contract-First Development:**
   - `docs/API_CONTRACT.md` and `docs/DATABASE_SCHEMA.md` are the shared contract between `backend/`, `frontend/`, and `tests/`.
   - Never invent or rename JSON fields on one side without updating `docs/API_CONTRACT.md` and notifying the team via Member 1.

2. **Directory Isolation:**
   - Backend work stays strictly inside `backend/`.
   - Frontend work stays strictly inside `frontend/`.
   - Automated tests stay strictly inside `tests/`.
   - Pitch deck & presentation assets stay strictly inside `ppt/` and `docs/DEMO_SCRIPT.md`.

3. **Git Branching Discipline:**
   - Never commit directly to `main`.
   - Use prefix branches: `feat/backend-*`, `feat/frontend-*`, `test/*`, `docs/*`.
   - Before starting a session, remind the user to `git pull origin main` so `API_CONTRACT.md` and `AGENTS.md` stay synchronized across all 5 laptops.

4. **Demo Resilience (Offline-Safe):**
   - Backend must support `DATABASE_URL` pointing to PostgreSQL OR fallback cleanly to local SQLite (`sqlite:///./kisansetu.db`).
   - Seed script (`backend/app/seed.py`) must populate realistic Indian farmer & buyer demo data (Patna, Nashik, Indore, Bengaluru) so the demo works even without internet.
