# Backend Workspace Rules (`backend/AGENTS.md`)

> Applies to **Member 2 (Backend Developer)** and any agent editing inside `backend/`.

## Ownership & Boundaries
- You own `backend/` ONLY. Do NOT modify `frontend/`, `tests/`, or `ppt/`.
- Always conform 100% to `docs/DATABASE_SCHEMA.md` and `docs/API_CONTRACT.md`.

## Tech & Folder Layout
```text
backend/
├── app/
│   ├── main.py              # FastAPI app, CORS, router mounts, static uploads (non-KYC only)
│   ├── config.py            # Settings (DATABASE_URL with SQLite fallback, JWT secret)
│   ├── db.py                # SQLAlchemy engine & SessionLocal
│   ├── models/              # SQLAlchemy ORM models (8 tables)
│   ├── schemas/             # Pydantic v2 request/response schemas
│   ├── services/            # Verhoeff Aadhaar check, unit converter, Haversine, AI fair price & voice parser
│   ├── routers/             # auth, users, listings, prices, chats (REST+WS), deals, logistics, ratings, ai
│   └── seed.py              # Idempotent demo seed data
├── uploads/
│   ├── public_media/        # Profile & crop photos (served safely)
│   └── private_kyc/         # Aadhaar photos (NEVER served via public static route)
├── requirements.txt
└── .env.example
```

## Critical Backend Rules
1. **Privacy First:** Never return `phone`, `aadhaar_number`, `masked_aadhaar`, `aadhaar_photo_url`, or `password_hash` in any public listing, search, chat, or public profile response.
2. **Verhoeff Validation:** Validate Aadhaar numbers using the real Verhoeff algorithm; store only `masked_aadhaar` + `aadhaar_hash` (SHA-256) + private image path.
3. **Unit Math:** Store all weights in `kg` and prices in `price_per_kg`. Convert `quintal` (`* 100` for qty, `/ 100` for price) at API boundary.
4. **Atomic Deal Completion:** When a deal is marked `completed` and rated, update `users.total_sold_kg`, `users.total_deals`, `users.avg_rating`, and `users.trust_score` inside one DB transaction.
