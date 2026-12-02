# KisanSetu — Database Schema (`docs/DATABASE_SCHEMA.md`)

> All tables use SQLAlchemy ORM with PostgreSQL (`DATABASE_URL`) and local SQLite fallback.
> **Strict Privacy Rule:** `user_kyc_private` is NEVER joined into public user/listing/chat responses.

---

## 1. `users` (Public & Account Identity)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `UUID / String(36)` PK | Primary user ID |
| `name` | `String(120)` NOT NULL | Display name |
| `email` | `String(180)` UNIQUE NULL | Optional if phone provided |
| `phone_login_hash` | `String(255)` UNIQUE NULL | Hashed/indexed login lookup for phone auth |
| `password_hash` | `String(255)` NOT NULL | Bcrypt hash (never returned) |
| `role` | `String(20)` NOT NULL | `farmer` \| `buyer` \| `both` |
| `preferred_language` | `String(10)` DEFAULT `'hi'` | ISO code (`en`, `hi`, `bn`, `mr`, `te`, `ta`, `gu`, `pa`, `kn`, `ml`, `or`, `ur`) |
| `photo_url` | `String(500)` NULL | Public avatar path |
| `address_line` | `String(300)` NOT NULL | Village / locality / street |
| `district` | `String(100)` NOT NULL | District |
| `state` | `String(100)` NOT NULL | State |
| `pincode` | `String(12)` NULL | Postal code |
| `latitude` | `Float` NULL | GPS latitude |
| `longitude` | `Float` NULL | GPS longitude |
| `is_aadhaar_verified` | `Boolean` DEFAULT `False` | Public trust badge flag ONLY |
| `trust_score` | `Integer` DEFAULT `15` | `0–100` calculated score |
| `avg_rating` | `Float` DEFAULT `0.0` | `0.0–5.0` average buyer rating |
| `rating_count` | `Integer` DEFAULT `0` | Number of ratings received |
| `total_sold_kg` | `Float` DEFAULT `0.0` | Auto-incremented on deal completion |
| `total_bought_kg` | `Float` DEFAULT `0.0` | Auto-incremented on deal completion |
| `total_deals` | `Integer` DEFAULT `0` | Completed deal count |
| `created_at` | `DateTime` DEFAULT UTC | Creation timestamp |

---

## 2. `user_kyc_private` (Strictly Private — Owner & Auth Only)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `user_id` | `String(36)` PK, FK -> `users.id` | 1-to-1 private record |
| `phone_private` | `String(20)` NULL | Private phone number (masked/hidden from public) |
| `masked_aadhaar` | `String(20)` NULL | Format `XXXX-XXXX-1234` |
| `aadhaar_hash` | `String(64)` UNIQUE NULL | SHA-256 hash of 12-digit Aadhaar (prevents duplicate fake accounts) |
| `aadhaar_photo_path` | `String(500)` NULL | Stored in `uploads/private_kyc/` (never statically served) |
| `verified_at` | `DateTime` NULL | Timestamp of Verhoeff + document upload verification |

---

## 3. `listings` (Farmer Sell & Buyer Demand Marketplace)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `String(36)` PK | Listing ID |
| `seller_id` | `String(36)` FK -> `users.id` | Creator ID |
| `listing_type` | `String(10)` DEFAULT `'sell'` | `'sell'` (Farmer offering) \| `'buy'` (Buyer demand) |
| `crop_name` | `String(120)` NOT NULL | Standardized English/local name (e.g., `Brinjal`, `Tomato`) |
| `category` | `String(50)` NOT NULL | `vegetables` \| `grains` \| `fruits` \| `spices` \| `pulses` |
| `quality_grade` | `String(10)` DEFAULT `'A'` | `'A'` \| `'B'` \| `'Organic'` |
| `quantity_kg` | `Float` NOT NULL | Available quantity normalized to `kg` |
| `display_unit` | `String(10)` DEFAULT `'kg'` | `'kg'` \| `'quintal'` (preferred display unit) |
| `price_per_kg` | `Float` NOT NULL | Price normalized to `₹/kg` |
| `min_order_kg` | `Float` DEFAULT `10.0` | Minimum order in `kg` |
| `mandi_ref_price_per_kg` | `Float` NOT NULL | Benchmark mandi price for transparent comparison |
| `harvest_date` | `String(20)` NULL | `YYYY-MM-DD` |
| `photos_json` | `Text` DEFAULT `'[]'` | JSON array of public media URLs |
| `description` | `Text` NULL | Optional crop notes |
| `status` | `String(20)` DEFAULT `'active'` | `'active'` \| `'sold_out'` \| `'paused'` |
| `created_at` | `DateTime` DEFAULT UTC | Creation timestamp |

---

## 4. `chats` (Buyer–Seller Conversation Rooms)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `String(36)` PK | Chat room ID |
| `listing_id` | `String(36)` FK -> `listings.id` | Related listing |
| `buyer_id` | `String(36)` FK -> `users.id` | Buyer ID |
| `seller_id` | `String(36)` FK -> `users.id` | Seller ID |
| `last_message_at` | `DateTime` DEFAULT UTC | Sorting timestamp |

---

## 5. `messages` (Chat Messages + Structured Offers)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `String(36)` PK | Message ID |
| `chat_id` | `String(36)` FK -> `chats.id` | Parent chat |
| `sender_id` | `String(36)` FK -> `users.id` | Sender |
| `message_type` | `String(20)` DEFAULT `'text'` | `'text'` \| `'offer'` \| `'call_signal'` \| `'system'` |
| `content` | `Text` NOT NULL | Original text |
| `source_lang` | `String(10)` DEFAULT `'hi'` | Sender language |
| `offer_qty_kg` | `Float` NULL | Set when `message_type == 'offer'` |
| `offer_price_per_kg` | `Float` NULL | Set when `message_type == 'offer'` |
| `offer_status` | `String(20)` NULL | `'pending'` \| `'accepted'` \| `'rejected'` |
| `created_at` | `DateTime` DEFAULT UTC | Timestamp |

---

## 6. `deals` (Locked Purchases & Escrow Ledger)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `String(36)` PK | Deal ID |
| `listing_id` | `String(36)` FK -> `listings.id` | Listing |
| `chat_id` | `String(36)` FK -> `chats.id` | Source chat |
| `buyer_id` | `String(36)` FK -> `users.id` | Buyer |
| `seller_id` | `String(36)` FK -> `users.id` | Seller |
| `agreed_qty_kg` | `Float` NOT NULL | Final locked weight in `kg` |
| `agreed_price_per_kg` | `Float` NOT NULL | Final locked rate in `₹/kg` |
| `total_amount` | `Float` NOT NULL | `agreed_qty_kg * agreed_price_per_kg` |
| `escrow_status` | `String(20)` DEFAULT `'held'` | `'held'` \| `'released'` |
| `deal_status` | `String(20)` DEFAULT `'locked'` | `'locked'` \| `'in_transit'` \| `'completed'` \| `'cancelled'` |
| `is_rated` | `Boolean` DEFAULT `False` | Prevents duplicate rating |
| `created_at` | `DateTime` DEFAULT UTC | Timestamp |

---

## 7. `logistics` (Transport Booking & Delivery Tracking)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `String(36)` PK | Logistics ID |
| `deal_id` | `String(36)` UNIQUE FK -> `deals.id` | Linked deal |
| `pickup_address` | `String(300)` NOT NULL | Farmer location |
| `drop_address` | `String(300)` NOT NULL | Buyer location |
| `distance_km` | `Float` NOT NULL | Haversine distance |
| `vehicle_type` | `String(30)` NOT NULL | `'auto'` \| `'tata_ace'` \| `'mini_truck'` |
| `transport_cost` | `Float` NOT NULL | Total calculated fare (`₹`) |
| `cost_payer` | `String(20)` DEFAULT `'buyer'` | `'buyer'` \| `'seller'` \| `'split_50_50'` |
| `delivery_status` | `String(30)` DEFAULT `'pickup_scheduled'` | `'pickup_scheduled'` \| `'picked_up'` \| `'in_transit'` \| `'delivered'` |
| `updated_at` | `DateTime` DEFAULT UTC | Last status update |

---

## 8. `ratings` (Buyer Feedback -> Seller Trust Ledger)
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `String(36)` PK | Rating ID |
| `deal_id` | `String(36)` UNIQUE FK -> `deals.id` | One rating per completed deal |
| `buyer_id` | `String(36)` FK -> `users.id` | Reviewer |
| `seller_id` | `String(36)` FK -> `users.id` | Rated seller |
| `stars` | `Integer` NOT NULL | `1` to `5` |
| `review_text` | `Text` NULL | Optional feedback |
| `created_at` | `DateTime` DEFAULT UTC | Timestamp |
