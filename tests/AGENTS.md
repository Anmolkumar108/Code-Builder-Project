# QA & Testing Workspace Rules (`tests/AGENTS.md`)

> Applies to **Member 4 (QA & Testing Engineer)** and any agent editing inside `tests/`.

## Ownership & Boundaries
- You own `tests/` ONLY (and may document reproducible defects in `docs/BUGS.md`).
- Do NOT edit production source code in `backend/` or `frontend/`.

## Folder Layout
```text
tests/
├── api/
│   ├── conftest.py                  # FastAPI TestClient / live server fixtures
│   ├── test_auth_and_privacy.py     # Verhoeff Aadhaar check + zero-leak privacy tests
│   ├── test_marketplace_units.py    # Kg ↔ Quintal conversion & search filter tests
│   ├── test_deals_logistics.py      # Deal lock, logistics estimate & escrow status
│   └── test_rating_ledger.py        # Rating submission -> auto-update seller Own ID stats
├── e2e/
│   └── test_full_journey.spec.ts    # Playwright mobile & desktop E2E flow
└── README.md
```

## Critical QA Rules
1. Every test must assert against the exact schemas in `docs/API_CONTRACT.md`.
2. Explicitly test negative/edge cases: invalid Aadhaar (`123456789012`), order below `min_order_kg`, order exceeding `quantity_kg`, unauthorized access to private KYC/chats, and cross-unit searches (`quintal` vs `kg`).
