---
name: verify
description: Drive the running app (mock mode) in a real browser to verify a change end-to-end, outside the test suite.
---

# Verifying changes by driving the app

No build step — serve the repo root and drive it with Playwright in mock
(localStorage) mode. Do **not** reuse the Playwright test suite for this;
write a throwaway driving script.

1. Serve: `python -m http.server <port> -d .` from the repo root (any free
   port; the E2E suite owns 8000). Use a fresh browser context so the
   server's hard JS caching can't serve stale files.
2. Force mock mode with an init script (config.local.js may hold a real
   Supabase URL):
   ```js
   await page.addInitScript(() => {
       window.CONFIG = { SUPABASE_URL: null, SUPABASE_PUBLISHABLE_KEY: null,
                         APP_TITLE: 'Listlet Meals', DB_TABLE: 'listlet_meals' };
   });
   ```
3. Seed localStorage before navigating to a view: keys are
   `listlet_listlet_meals_<listName>` (`library`, plus any calendar name),
   each an array of `{ id, list_name, content: JSON-string, created_at,
   updated_at }`. A non-empty library suppresses the demo auto-seed.
4. Drive a deterministic week via `/?list=planner&date=2026-06-06`
   (a Saturday), screenshot, and probe error paths at the UI.
5. Run the script with `NODE_PATH=<repo>/node_modules node script.js` if it
   lives outside the repo (`@playwright/test` resolves from the repo).

Gotcha: in a git worktree, junction `node_modules` from the main checkout
(`New-Item -ItemType Junction`) — installs/CLI `.env` live only there.
