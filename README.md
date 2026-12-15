# Beauty Beauty — three-view simulator & AI Evaluation Lab

Static demo of a beauty marketplace + salon OS. Customer, Salon and Admin apps run side by side on **simulated data, entirely in the browser** (no server, no accounts, no real payments).

Live: https://tareqtouhid.github.io/Beauty-Beauty/

- `simulator.html` — three live-synced views and a scenario runner (happy path, declined payment + retry/cancel, two customers racing one slot, delay, cancel, no-show)
- `app.html?as=customer|seller` and `admin.html?as=admin` — each app full screen (Admin includes the AI Evaluation Lab: 300 cases, release gates)
- `backend.js` — in-browser port of the server's booking rules and role-scoped store; state in `localStorage`, cross-frame sync via `BroadcastChannel`
- `ai-eval-lab-review.html` — standalone review table of the evaluation cases
- Fonts: Manrope (Customer/Salon), General Sans (Admin); see licence files in `fonts/`

All names and data are fictional.

## Repository layout
- Repo root: the static GitHub Pages simulator (browser-only, localStorage).
- `app/`: the real app with a backend (Node + SQLite today; moving to Postgres). See `app/README.md` and `CONTRIBUTING.md`.
