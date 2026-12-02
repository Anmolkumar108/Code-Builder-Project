# KisanSetu — Shared API & WebSocket Contract (`docs/API_CONTRACT.md`)

> **Law for `backend/`, `frontend/`, and `tests/`.**
> Base URL (Dev): `http://localhost:8000` | WebSocket: `ws://localhost:8000`
> Auth Header: `Authorization: Bearer <access_token>`

---

## 1. Standard Schemas

### `UserPublic` (Used on Listings, Seller Profiles, Chat Headers)
```json
{
  "id": "usr_01",
  "name": "Ramesh Kumar",
  "role": "farmer",
  "preferred_language": "hi",
  "photo_url": "/media/ramesh.jpg",
  "address_line": "Bihta Village",
  "district": "Patna",
  "state": "Bihar",
  "pincode": "801103",
  "latitude": 25.5667,
  "longitude": 84.8667,
  "is_aadhaar_verified": true,
  "trust_score": 88,
  "avg_rating": 4.8,
  "rating_count": 14,
  "total_sold_kg": 2450.0,
  "total_bought_kg": 0.0,
  "total_deals": 14
}
```
> **PRIVACY RULE:** `UserPublic` MUST NEVER contain `phone`, `aadhaar_number`, `masked_aadhaar`, or `aadhaar_photo_path`.

### `UserMe` (Returned ONLY to the logged-in owner on `/api/users/me` & Auth)
Includes all `UserPublic` fields PLUS:
```json
{
  "email": "ramesh@example.com",
  "phone_masked": "XXXXXX4321",
  "masked_aadhaar": "XXXX-XXXX-9012"
}
```

---

## 2. Auth & Private KYC Endpoints

### `POST /api/auth/register` (`multipart/form-data` or JSON + file upload)
- **Fields:** `name`, `password`, `role` (`farmer|buyer|both`), `preferred_language`, `email` (optional), `phone` (optional — at least one of email/phone required), `address_line`, `district`, `state`, `pincode`, `latitude` (optional), `longitude` (optional), `aadhaar_number` (optional 12-digit), `profile_photo` (file, optional), `aadhaar_photo` (file, optional).
- **Behavior:** If `aadhaar_number` is sent, validate via Verhoeff algorithm (`400 Bad Request` if invalid).
- **Response (`201`):** `{ "access_token": "<jwt>", "token_type": "bearer", "user": <UserMe> }`

### `POST /api/auth/login`
- **Request:** `{ "identifier": "9876543210 or email", "password": "secret" }`
- **Response (`200`):** `{ "access_token": "<jwt>", "token_type": "bearer", "user": <UserMe> }`

### `POST /api/users/me/kyc` (Protected, `multipart/form-data`)
- **Fields:** `aadhaar_number` (12-digit Verhoeff valid), `aadhaar_photo` (file)
- **Response (`200`):** `{ "is_aadhaar_verified": true, "masked_aadhaar": "XXXX-XXXX-9012", "trust_score": 50 }`

### `PATCH /api/users/me/language` (Protected)
- **Request:** `{ "preferred_language": "mr" }`
- **Response (`200`):** `{ "preferred_language": "mr" }`

### `GET /api/users/{user_id}/public`
- **Response (`200`):**
```json
{
  "user": <UserPublic>,
  "recent_listings": [<ListingOut>],
  "past_deals_summary": [
    { "crop_name": "Brinjal", "qty_kg": 500, "price_per_kg": 25.0, "completed_at": "2026-11-20T10:00:00Z" }
  ],
  "reviews": [
    { "buyer_name": "Priya Traders", "stars": 5, "review_text": "Fresh quality, on-time dispatch", "created_at": "..." }
  ]
}
```

---

## 3. Marketplace & Unit-Normalized Listings

### `GET /api/listings`
- **Query Params:**
  - `q` (search crop name)
  - `listing_type` (`sell` | `buy` | `all`, default `all`)
  - `category` (`vegetables` | `grains` | `fruits` | `spices` | `pulses`)
  - `min_qty` + `unit` (`kg` | `quintal` — backend converts `quintal * 100` to compare against `quantity_kg`)
  - `max_price` + `unit` (`kg` | `quintal`)
  - `lat`, `lng` (optional — computes `distance_km` from user)
- **Response (`200`):**
```json
{
  "items": [
    {
      "id": "lst_01",
      "listing_type": "sell",
      "crop_name": "Brinjal",
      "category": "vegetables",
      "quality_grade": "A",
      "quantity_kg": 500.0,
      "display_unit": "quintal",
      "price_per_kg": 25.0,
      "price_per_quintal": 2500.0,
      "min_order_kg": 50.0,
      "mandi_ref_price_per_kg": 21.0,
      "middleman_est_price_per_kg": 17.2,
      "farmer_gain_pct": 45.3,
      "harvest_date": "2026-12-01",
      "photos": ["/media/brinjal1.jpg"],
      "distance_km": 12.4,
      "status": "active",
      "seller": <UserPublic>
    }
  ]
}
```

### `POST /api/listings` (Protected, JSON or `multipart/form-data`)
- **Request:**
  - `listing_type` (`sell` | `buy`)
  - `crop_name`, `category`, `quality_grade`
  - `quantity` (float), `unit` (`kg` | `quintal`)
  - `price` (float), `price_unit` (`kg` | `quintal`)
  - `min_order` (float), `min_order_unit` (`kg` | `quintal`)
  - `harvest_date`, `description`, `photos` (files or URLs)
- **Response (`201`):** `<ListingOut>`

### `GET /api/listings/{id}`
- **Response (`200`):** `<ListingOut>` (includes full `seller` public profile summary).

---

## 4. Smart Agriculture AI & Pricing Endpoints

### `GET /api/prices/suggest?crop=Tomato&district=Patna`
- **Response (`200`):**
```json
{
  "crop": "Tomato",
  "mandi_ref_price_per_kg": 22.0,
  "middleman_est_price_per_kg": 18.0,
  "suggested_min_price_per_kg": 24.0,
  "suggested_max_price_per_kg": 28.0,
  "demand_trend": "high",
  "advisory": "High local demand in Patna mandi; avoid selling below ₹24/kg."
}
```

### `POST /api/ai/parse-voice-listing`
- **Request:** `{ "transcript": "2 quintal tamatar 25 rupaye kilo", "language": "hi" }`
- **Response (`200`):**
```json
{
  "crop_name": "Tomato",
  "category": "vegetables",
  "quantity": 2.0,
  "unit": "quintal",
  "price": 25.0,
  "price_unit": "kg",
  "confidence": 0.92
}
```

---

## 5. Chat, Masked Call, Deal Lock & Translation

### `POST /api/chats` (Protected)
- **Request:** `{ "listing_id": "lst_01" }`
- **Response (`200`):** `{ "chat_id": "cht_01", "listing": <ListingOut>, "other_user": <UserPublic>, "messages": [<MessageOut>] }`

### `WS /ws/chats/{chat_id}?token=<jwt>`
- **Client Send JSON:**
  - Text: `{ "message_type": "text", "content": "50 kg chahiye, kya rate hoga?", "source_lang": "hi" }`
  - Offer: `{ "message_type": "offer", "offer_qty_kg": 50, "offer_price_per_kg": 25.0, "content": "Offer: 50 kg @ ₹25/kg" }`
  - Masked Call Request: `{ "message_type": "call_signal", "content": "Requested masked in-app voice call" }`
- **Server Broadcast JSON:** `<MessageOut>`

### `POST /api/ai/translate`
- **Request:** `{ "text": "50 kg chahiye", "target_lang": "ta" }`
- **Response (`200`):** `{ "translated_text": "50 கிலோ தேவை", "target_lang": "ta" }`

### `POST /api/deals` (Protected — Lock Deal from Chat/Offer)
- **Request:** `{ "chat_id": "cht_01", "listing_id": "lst_01", "agreed_qty_kg": 50.0, "agreed_price_per_kg": 25.0 }`
- **Validations:** Reject `400` if `agreed_qty_kg < listing.min_order_kg` or `agreed_qty_kg > listing.quantity_kg`.
- **Response (`201`):**
```json
{
  "id": "dl_01",
  "agreed_qty_kg": 50.0,
  "agreed_price_per_kg": 25.0,
  "total_amount": 1250.0,
  "escrow_status": "held",
  "deal_status": "locked"
}
```

---

## 6. Logistics & Ratings (Auto-Update Seller Ledger)

### `POST /api/logistics/estimate` (Protected)
- **Request:** `{ "deal_id": "dl_01", "vehicle_type": "tata_ace", "cost_payer": "buyer" }`
- **Response (`200`):**
```json
{
  "distance_km": 18.5,
  "vehicle_type": "tata_ace",
  "estimated_cost": 407.0,
  "cost_payer": "buyer"
}
```

### `POST /api/logistics/book` (Protected)
- **Request:** `{ "deal_id": "dl_01", "vehicle_type": "tata_ace", "cost_payer": "buyer" }`
- **Response (`201`):** `{ "id": "log_01", "deal_id": "dl_01", "delivery_status": "pickup_scheduled", "distance_km": 18.5, "transport_cost": 407.0 }`

### `PATCH /api/logistics/{logistics_id}/status` (Protected)
- **Request:** `{ "delivery_status": "delivered" }`
- **Behavior:** When `delivered`, updates linked deal `deal_status = "completed"`, `escrow_status = "released"`, and updates `users.total_sold_kg`, `users.total_bought_kg`, `users.total_deals`.

### `POST /api/deals/{deal_id}/complete` (Protected — direct completion shortcut if buyer confirms delivery)
- Marks deal `completed`, releases escrow, increments `total_sold_kg` & `total_deals`.

### `POST /api/ratings` (Protected — Buyer rates Seller after completed deal)
- **Request:** `{ "deal_id": "dl_01", "stars": 5, "review_text": "Fresh brinjal and fast delivery!" }`
- **Behavior:** Atomically recalculates `seller.avg_rating`, `seller.rating_count`, and `seller.trust_score`!
- **Response (`201`):** `{ "rating_id": "rat_01", "seller_avg_rating": 4.9, "seller_trust_score": 92 }`
