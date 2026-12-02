# KisanSetu — Complete Product Flow & Business Logic (`docs/PRODUCT_FLOW.md`)

## 1. Screen-by-Screen Specification

### Screen 1: Register & Login (`/auth`)
- **Login Mode:**
  - Input: `Email or Phone Number` + `Password`
- **Register Mode (3-Step Guided Flow):**
  - **Step 1 (Account):** Name, Email (optional if Phone given) OR Phone Number (required for farmers without email), Password, Role (`farmer`, `buyer`, `both`), Preferred Language (`hi`, `en`, etc.).
  - **Step 2 (Photo & Smart Location):**
    - Profile Photo upload (camera/gallery).
    - **Live GPS Auto-Detect Button:** Uses browser Geolocation + reverse geocoding to auto-fill `address_line`, `district`, `state`, `pincode`, `latitude`, `longitude`.
    - **Manual Override:** User can freely edit or enter a different address if registering from another location.
  - **Step 3 (Private Aadhaar Verification — Optional at signup, strongly encouraged):**
    - 12-digit Aadhaar number (validated via Verhoeff algorithm) + Aadhaar front/back photo upload.
    - **Privacy Guarantee Banner:** *"Your Aadhaar and Mobile Number are 100% private and never shown to any buyer or seller."*
    - If skipped: Account shows `Not Verified ⚠️`. If completed: `Aadhaar Verified ✅`.

---

### Screen 2: Main Dashboard / Choose Page (`/`)
- **Top Header:**
  - User Profile Photo + User Name
  - **All-India Language Switcher** (`en`, `hi`, `bn`, `mr`, `te`, `ta`, `gu`, `pa`, `kn`, `ml`, `or`, `ur`) — updates 100% of platform text dynamically.
- **Primary Action Section:**
  - Big Card 1: **`Buy / खरीदना है`** → Navigates to `/buy`
  - Big Card 2: **`Sell / बेचना है`** → Navigates to `/sell`
- **Own ID & Trust Ledger Card (Auto-created at registration):**
  - Owner Name + Profile Photo
  - Complete Address
  - Verification Badge (`Aadhaar Verified ✅` or `Not Verified ⚠️`)
  - **Trust Score (`0–100`)** + **Average Rating (`⭐ X.X`)**
  - **Account Ledger:** Total Sold (`kg` & `quintal`), Active Deals, Completed Deals, and quick link to view Public Trust Profile (`/users/[id]`).

---

### Screen 3: Buyer Marketplace Home & Search Popup (`/buy`)
- **Pre-Search E-Commerce Home Feed:**
  - Category Pills (`All`, `Vegetables / Sabzi`, `Grains / Anaj`, `Fruits / Phal`, `Spices / Masale`)
  - Featured / Nearby Fresh Crops grid
- **Search Bar (Type + `🎤 Mic`):**
  - Users can type OR tap **🎤 Mic** to speak crop name in their selected language.
  - Focusing/triggering search opens the **Quick Requirement Filter Popup**:
    1. *What do you want to buy?* (Crop Name)
    2. *How much quantity?* (Number)
    3. *Unit?* (`Kg` or `Quintal`)
    4. *Max Price / Budget?* (`₹ per Kg` or `₹ per Quintal`)
- **Marketplace Cards (with Side-by-Side Buy/Sell & `🔊 Speaker`):**
  - Shows Crop Photo, Name, Available Quantity (in user's preferred unit), Price (`₹/kg` + `₹/quintal`), Distance (`km`), Seller Name, `Aadhaar Verified ✅` badge, Rating (`⭐`), and **Transparent Price Proof Bar** (*Middleman vs Mandi vs Direct*).
  - **🔊 Read-Aloud Button** on every card speaks all key card details in the active language for low-literacy users.

---

### Screen 4: Listing Detail & Seller Public Trust Profile (`/listings/[id]`)
- **Product Details:** Multiple photos carousel, harvest date, quality grade, available stock, `min_order_kg`, capacity, and **Transparent Price Proof Bar**.
- **Seller Public Trust Card:**
  - Name, Photo, District/State (never private phone or Aadhaar!), `Aadhaar Verified ✅` / `Not Verified ⚠️`, Trust Score (`0–100`), Average Rating (`⭐`).
  - **Past Sales Proof (Trust Builder):** Total sold (`kg`), completed deals count, list of past sold crops, and verified buyer reviews/ratings.
- **Primary CTA:** **`Connect & Chat with Seller`** (opens/creates `/chat/[chatId]`).

---

### Screen 5: Sell Product Form (`/sell`)
- **Voice-to-Form Smart Fill (`🎤 Speak to Fill`):**
  - Farmer taps Mic and speaks naturally (e.g., *"2 quintal tamatar 25 rupaye kilo"*); backend parser auto-fills Crop Name, Quantity, Unit, and Price!
- **Form Fields:**
  - Crop Name + Category + Quality Grade (`A` / `B`)
  - Quantity + Unit (`Kg` or `Quintal`)
  - Price (`₹ per Kg` or `₹ per Quintal`) + **AI Fair Price Advisor** showing live suggested fair range & Mandi benchmark
  - Minimum Order Quantity (`min_order`) + Harvest Date
  - Multiple Crop Photos upload
  - **🔊 Read-Aloud** button next to form sections so farmers can hear instructions.

---

### Screen 6: Connect Chatbox, Masked Call, Deal Lock & Rating (`/chat/[chatId]`)
- **Header:** Seller/Buyer Name + Photo + `Aadhaar Verified ✅` badge + **Masked In-App Call Button 📞** (triggers safe signaling notification without leaking personal phone numbers) + **Auto-Translate Toggle**.
- **Chat Area:** Real-time WebSocket messages + structured **Price Offer Cards** (`Qty + Price/kg + Accept/Reject`).
- **Footer:** Text input + **🎤 Voice-to-Text Mic** + Send button + **"Send Offer / Lock Deal"** action button.
- **Post-Deal Flow:**
  1. Deal Locked → Escrow badge shows `Payment Protected (Held)` → **"Arrange Logistics"** button activates.
  2. Delivery Completed → Buyer sees **Rating & Review Modal** (`1–5 Stars + Review`).
  3. Submitting Rating atomically updates Seller's `Own ID` & Public Trust Profile!

---

### Screen 7: Logistics Support & Tracking (Modal / `/chat/[chatId]` Tab)
- Uses GPS coordinates of Farmer (Pickup) and Buyer (Drop) to calculate `distance_km` via Haversine formula.
- **Vehicle Options:**
  - `E-Rickshaw / Auto` (`<= 300 kg`, `₹12/km`, min `₹150`)
  - `Tata Ace / Mini Truck` (`<= 1,500 kg`, `₹22/km`, min `₹350`)
  - `Tractor / Medium Truck` (`> 1,500 kg`, `₹35/km`, min `₹600`)
- Displays transparent fare estimate, payer split (`Buyer` / `Seller` / `50-50`), and live tracker (`Pickup Scheduled → Picked Up → In Transit → Delivered`).

---

## 2. Core Formulas

### Kisan Trust Score (`0–100`)
- Base Profile Complete (Photo + Location): `+15`
- Aadhaar Verified (`is_aadhaar_verified == True`): `+35`
- Completed Deals (`min(total_deals * 5, 30)`): up to `+30`
- Buyer Rating (`(avg_rating / 5.0) * 20` if rated, else `0`): up to `+20`

### Transparent Pricing Comparison
- `middleman_price_per_kg = round(mandi_ref_price * 0.82, 2)`
- `farmer_gain_pct = round(((listing_price - middleman_price) / middleman_price) * 100, 1)`
- `retail_est_price = round(mandi_ref_price * 1.45, 2)`
- `buyer_savings_pct = round(((retail_est_price - listing_price) / retail_est_price) * 100, 1)`
