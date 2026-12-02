# KisanSetu Backend (`backend/`) — Member 2

## Setup
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate      # Windows
pip install -r requirements.txt
copy .env.example .env
```

## Run Server (After implementing `app/main.py`)
```bash
uvicorn app.main:app --reload --port 8000
```
- Swagger API Docs: `http://localhost:8000/docs`
- Read `backend/AGENTS.md`, `docs/DATABASE_SCHEMA.md`, and `docs/API_CONTRACT.md` before coding.
