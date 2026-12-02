# KisanSetu — Cloud & Local Live Deployment Guide

KisanSetu has **3 independent applications** in this repository:
1. `backend/` — Python FastAPI + WebSockets + SQLAlchemy + RapidOCR (`Port 8000`)
2. `frontend/` — User-Facing Marketplace & Sahayak AI Next.js App (`Port 3000`)
3. `admin-portal/` — Isolated External Enterprise Admin Portal Next.js App (`Port 3001`)

---

## Why Vercel Fails If Deployed From Repo Root

If you import the repository on Vercel with **Root Directory = `.` (empty)**, Vercel looks for a root `package.json` and immediately fails with `Deployment has failed`.

Instead, create **two separate Vercel projects** from this same GitHub repo:

### 1. Deploy Backend (`backend/`) on Render or Railway
1. Connect this GitHub repository on **Render** (uses [render.yaml](../render.yaml) automatically) or **Railway** with Root Directory = `backend`.
2. Build Command: `pip install -r requirements.txt`
3. Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. Environment Variables:
   - `DATABASE_URL` = PostgreSQL connection string (optional; falls back to SQLite if omitted)
   - `JWT_SECRET` = strong random 32+ char secret
   - `CORS_ORIGINS` = `https://<your-user-app>.vercel.app,https://<your-admin-app>.vercel.app`
   - `OTP_DEMO_PREVIEW` = `false` (set `true` only for hackathon stage demo without SMTP)

### 2. Deploy User App (`frontend/`) on Vercel
1. Create a Vercel Project -> Import this GitHub repo.
2. **Framework Preset:** `Next.js`
3. **Root Directory:** `frontend` *(mandatory)*
4. **Environment Variables:**
   - `NEXT_PUBLIC_API_BASE_URL` = `https://<your-backend-domain>`
   - `NEXT_PUBLIC_WS_BASE_URL` = `wss://<your-backend-domain>`

### 3. Deploy External Admin Portal (`admin-portal/`) on Vercel
1. Create a **second** Vercel Project -> Import this same GitHub repo.
2. **Framework Preset:** `Next.js`
3. **Root Directory:** `admin-portal` *(mandatory)*
4. **Environment Variables:**
   - `NEXT_PUBLIC_API_BASE_URL` = `https://<your-backend-domain>`
   - `NEXT_PUBLIC_USER_APP_URL` = `https://<your-user-app>.vercel.app`

---

## Local Live Run (All 3 Servers)

```powershell
# Terminal 1 — Backend (Port 8000)
cd backend
.\.venv\Scripts\python.exe -m app.seed
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — User Frontend (Port 3000)
cd frontend
npm run start

# Terminal 3 — External Admin Portal (Port 3001)
cd admin-portal
npm run start
```
