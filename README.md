# Beauty Beauty — three-view simulator & AI Evaluation Lab

Static demo of a beauty marketplace + salon OS. Customer, Salon and Admin apps run side by side on **simulated data, entirely in the browser** (no server, no accounts, no real payments).

Live: https://tareqtouhid.github.io/Beauty-Beauty/

- `simulator.html` — three live-synced views and a scenario runner (happy path, declined payment + retry/cancel, two customers racing one slot, delay, cancel, no-show)
- `app.html?as=customer|seller` and `admin.html?as=admin` — each app full screen (Admin includes the AI Evaluation Lab: 318 cases, release gates)
- `backend.js` — the server's booking rules and role checks (`app/lib`) running in the browser; state in `localStorage`, cross-frame sync via `BroadcastChannel`
- `ai-eval-lab-review.html` — standalone review table of the evaluation cases
- Fonts: Manrope (Customer/Salon), General Sans (Admin); see licence files in `fonts/`

All names and data are fictional.

## Repository layout
- Repo root: the static GitHub Pages simulator (browser-only, localStorage). `app.html`, `admin.html`, `backend.js`, `css/` and `img/app/` are generated: change `app/` and run `npm run build:pages` there. CI fails if they are out of date.
- `app/`: the real app with a backend (Node + SQLite today; moving to Postgres). See `app/README.md` and `CONTRIBUTING.md`.
