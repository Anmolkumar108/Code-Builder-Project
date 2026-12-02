# KisanSetu QA & Testing (`tests/`) — Member 4

## Setup
```bash
cd tests
pip install pytest httpx playwright
playwright install chromium
```

## Run Tests (After test suites are written)
```bash
pytest -v
npx playwright test
```
- Read `tests/AGENTS.md` and `docs/API_CONTRACT.md` before writing tests.
