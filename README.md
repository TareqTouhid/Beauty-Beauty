# Beauty Beauty — three-view simulator & AI Evaluation Lab

Static demo of a beauty marketplace + salon OS. Customer, Salon and Admin apps run side by side on **simulated data, entirely in the browser** (no server, no accounts, no real payments).

Live: https://tareqtouhid.github.io/Beauty-Beauty/

- `index.html` — no page of its own: it sends visitors straight to `simulator.html`
- `simulator.html` — the Customer, Salon and Admin apps side by side, live-synced, each with a full view link, plus a demo data reset
- `app.html?as=customer|seller` and `admin.html?as=admin` — each app full screen (Admin includes the AI Evaluation Lab: 318 cases, release gates)
- `backend.js` — the server's booking rules and role checks (`app/lib`) running in the browser; state in `localStorage`, cross-frame sync via `BroadcastChannel`
- `ai-eval-lab-review.html` — standalone review table of the evaluation cases
- Fonts: Manrope (Customer/Salon), General Sans (Admin); see licence files in `fonts/`

All names and data are fictional.

## Live AI Concierge (optional)

In the customer app, the Concierge has two modes. **Rules engine** is the default: deterministic, no model, and the one the Evaluation Lab grades. **Live AI** uses [TensorPass AI Connect](https://github.com/tensorpass/aiconnect): a model on the visitor's own AI account answers, using four read-only tools that run in the page (search the catalogue, check open times, read your next appointment, read the salon policy). It cannot book, change or pay.

- Pages demo only. The server in `app/` keeps its strict content security policy and loads no outside script.
- The AI Connect script is one pinned version from jsDelivr with a subresource integrity hash, loaded only when Live AI is chosen. If it does not load, the rules engine is shown.
- To turn on TensorPass free answers, put the site key in `app/scripts/pages/aiconnect.json` and run `npm run build:pages`. The key is public (`tpk_…`); the build refuses anything else. A key works on one domain, so a copy of the demo on another host gets its own entry under `siteKeysByHost` in the same file.
- In the Admin app, the AI Evaluation Lab has a **Live model run**: 24 cases on budget, availability, policy, consent, safety, privacy and Arabic, graded with the same outcome checks as the rules engine. It uses the tester's own connected AI account, never the free answers. The checks match words, so read the answers too. `aiconnect-core.js` is the AI Connect SDK bundled for this run (Apache 2.0, licences in `app/scripts/pages/vendor/`).
- AI answers can be wrong. Do not type personal or medical details.

## Repository layout
- Repo root: the static GitHub Pages simulator (browser-only, localStorage). `app.html`, `admin.html`, `backend.js`, `css/` and `img/app/` are generated: change `app/` and run `npm run build:pages` there. CI fails if they are out of date.
- `app/`: the real app with a backend (Node + SQLite today; moving to Postgres). See `app/README.md` and `CONTRIBUTING.md`.
