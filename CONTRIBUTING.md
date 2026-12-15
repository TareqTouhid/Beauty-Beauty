# Contributing

- Work on a branch, never directly on `main`. Open a pull request using the template.
- `main` only changes through a pull request with passing checks. Merge with **squash**.
- Run the API tests before pushing: `cd app && npm test` (Node 22.13+).
- Keep pull requests small and focused; one concern per PR.
- Never commit passwords, keys or `.env` files. Demo passwords are generated on first run.

The static GitHub Pages demo lives at the repo root. The real app (Node server, database, tests) lives in `app/`.
