# KisanSetu — 3-Minute Winning Hackathon Demo Script (`docs/DEMO_SCRIPT.md`)

## Pre-Seeded Demo Personas (Must Exist in `backend/app/seed.py`)

1. **Farmer (Seller):**
   - **Name:** Ramesh Kumar (`ramesh@kisansetu.demo` / `+91-9800000001` / Password: `demo1234`)
   - **Location:** Bihta, Patna, Bihar (`25.5667, 84.8667`)
   - **Verification:** `Aadhaar Verified ✅` (Private masked `XXXX-XXXX-9012`, Trust Score `88`, Rating `⭐ 4.8`, `2,450 kg` sold)
   - **Listings:**
     - `Brinjal (Baingan)` — `5 Quintal` (`500 kg`) @ `₹25/kg` (`₹2,500/quintal`), Mandi Ref `₹21/kg`
     - `Tomato (Tamatar)` — `200 kg` @ `₹24/kg`, Mandi Ref `₹20/kg`

2. **Buyer (Wholesaler / Retailer):**
   - **Name:** Priya Fresh Mart (`priya@kisansetu.demo` / `+91-9800000002` / Password: `demo1234`)
   - **Location:** Kankarbagh, Patna, Bihar (`25.6000, 85.1500`)
   - **Verification:** `Aadhaar Verified ✅`

3. **Unverified Farmer (Contrast Demo):**
   - **Name:** Suresh Yadav (`suresh@kisansetu.demo`) — `Not Verified ⚠️` (shows how verification badge builds buyer confidence).

---

## Live Stage Walkthrough (3 Minutes)

1. **0:00–0:35 — Privacy-First Onboarding & Multilingual Switch:**
   - Show `/auth` with **Live GPS Auto-Detect** + **Private Aadhaar Upload**. Point out that invalid Aadhaar (`123456789012`) is rejected by Verhoeff check, and real phone/Aadhaar never appear in public APIs.
   - Log in as Ramesh → Show Main Dashboard + **Own ID Card** → Switch language from English to **Hindi** (or Marathi/Bengali) and watch the entire app translate instantly!

2. **0:35–1:15 — Voice-First Farmer Sell Flow (`🎤 Mic + AI Fair Price`):**
   - Tap **`Sell / बेचना है`** → Tap **🎤 Mic** and speak: *"2 quintal tamatar 25 rupaye kilo"* → Watch fields auto-fill + **AI Fair Price Advisor** confirm fair market rate!

3. **1:15–2:05 — Buyer Search, `🔊 Read Aloud`, & Trust Profile:**
   - Switch to Buyer (`Priya Fresh Mart`) → Open `/buy` → Use Search + Requirement Popup (`Brinjal | 50 Kg`). Show how Ramesh's `5 Quintal` listing automatically matches in `Kg`!
   - Click **🔊 Speaker** icon so judges hear the product card read aloud in Hindi.
   - Show **Transparent Price Proof Bar** (*Middleman ₹17.2/kg vs Mandi ₹21/kg vs Direct ₹25/kg — Farmer earns +45% more*).
   - Open Ramesh's **Public Trust Profile** showing past sold history and buyer ratings.

4. **2:05–3:00 — Chat, Masked Call, Logistics & Auto-Updated Ledger:**
   - Open Chat → Show **Masked Call** button + **Auto-Translate** + **Send Offer (`50 kg @ ₹25/kg`)** → Lock Deal (`Escrow Held`).
   - Book **Tata Ace Logistics** (auto-calculated distance & transparent fare) → Mark Delivered → Submit **5-Star Rating** → Return to Ramesh's `Own ID` and show `Total Sold` and `Rating` updated live!
