# Privacy, Trust & Rural Accessibility Rules

1. **Aadhaar & Phone Privacy (Strict Enforcement):**
   - Validate 12-digit Aadhaar numbers using the **Verhoeff checksum algorithm**. Reject invalid numbers like `123456789012` or `000000000000`.
   - Store Aadhaar photo files outside public static directories (e.g., `backend/uploads/private_kyc/`) and NEVER serve them publicly.
   - Public user objects (`UserPublic`) MUST NEVER include `aadhaar_number`, `masked_aadhaar`, `aadhaar_photo_url`, `phone`, or `password_hash`.
   - Only `GET /api/users/me` may return `masked_aadhaar` (`XXXX-XXXX-1234`) and `phone` to the authenticated owner.

2. **Unit Standardization (`kg` vs `quintal`):**
   - `1 quintal = 100 kg`.
   - Backend persists `quantity_kg`, `min_order_kg`, and `price_per_kg`.
   - When a user inputs `display_unit: "quintal"` with `quantity: 5` and `price: 2500`, convert to `quantity_kg = 500` and `price_per_kg = 25.0`.
   - Search filters accepting `unit=quintal` must multiply requested quantity by `100` before querying `quantity_kg >= requested_kg`.

3. **Multilingual & Dual Voice Accessibility:**
   - Every visible label, button, status, and error message on the frontend must use translation keys (`t('...')`) supporting: `en`, `hi`, `bn`, `mr`, `te`, `ta`, `gu`, `pa`, `kn`, `ml`, `or`, `ur`.
   - Provide **🎤 Voice Input** (Web Speech `SpeechRecognition`) on Search, Sell Form (voice-to-form parsing), and Chat Input.
   - Provide **🔊 Read Aloud** (Web Speech `SpeechSynthesis`) on every Marketplace Card, Listing Detail, and Sell Form section, speaking in the user's currently selected language.
