# Frontend Workspace Rules (`frontend/AGENTS.md`)

> Applies to **Member 3 (Frontend Developer)** and any agent editing inside `frontend/`.

## Ownership & Boundaries
- You own `frontend/` ONLY. Do NOT modify `backend/`, `tests/`, or `ppt/`.
- Consume endpoints and JSON fields strictly as defined in `docs/API_CONTRACT.md`.

## Tech & Folder Layout
```text
frontend/
├── src/
│   ├── app/
│   │   ├── page.tsx                 # Dashboard / Choose Page (Buy/Sell + Own ID)
│   │   ├── auth/page.tsx            # Register (GPS + Private Aadhaar) & Login
│   │   ├── buy/page.tsx             # E-commerce Home + Search + Filter Popup
│   │   ├── sell/page.tsx            # Post Crop + Voice Fill + AI Fair Price
│   │   ├── listings/[id]/page.tsx   # Listing Detail + Seller Public Trust Profile
│   │   └── chat/[chatId]/page.tsx   # Chat + Masked Call + Deal Lock + Logistics + Rating
│   ├── components/
│   │   ├── LanguageSwitcher.tsx     # 12+ Indian languages selector
│   │   ├── VoiceMicButton.tsx       # Speech-to-Text (🎤)
│   │   ├── ReadAloudButton.tsx      # Text-to-Speech (🔊)
│   │   ├── PriceProofBar.tsx        # Middleman vs Mandi vs Direct visual bar
│   │   ├── LogisticsModal.tsx       # Transport estimate, booking & live tracker
│   │   └── RatingModal.tsx          # Star rating & review modal
│   ├── i18n/                        # Complete translations for 12+ Indian languages
│   └── lib/                         # API client, WebSocket helper, unit formatter (kg/quintal)
├── package.json
└── .env.example
```

## Critical Frontend Rules
1. **Zero Hardcoded Text:** Wrap all UI strings in the translation helper so switching language updates the entire platform immediately.
2. **Graceful Browser APIs:** Handle browsers where `SpeechRecognition`, `SpeechSynthesis`, or `Geolocation` may be unavailable or denied (show friendly manual fallback, never crash).
3. **Mobile-First:** Primary viewport width `390px–430px` (mobile app feel) scaling cleanly to `1280px` laptop screens.
4. **Trust & Clarity:** Clearly separate public badges (`Aadhaar Verified ✅`) from private fields (never display raw phone/Aadhaar on public cards).
