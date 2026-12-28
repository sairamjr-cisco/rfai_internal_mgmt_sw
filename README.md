# RFAI Internal Management Software - Starter Pack

This archive contains the modular starter structure for both the FastAPI backend (`rfai_backend/`) and the React + TypeScript frontend (`rfai_frontend/`).

## Quickstart - Backend
```bash
cd rfai_backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Quickstart - Frontend
Copy the generated `App.jsx` prototype from the Canvas preview into `rfai_frontend/src/App.jsx` (or convert to `src/App.tsx`).

## Developer & OpenCode Workflow

OpenCode automatically loads [`AGENTS.md`](./AGENTS.md) from the repo root for stack context, live URLs (Render, Neon, Cloudflare), RBAC/`audit_logs` conventions, and safety rules (never expose `.env` secrets or modify `.env.production`).

### Custom Agents (`.opencode/agent/`)

| Agent | Scope | When to Use |
| :--- | :--- | :--- |
| `@rfai-bug-triage` | Read-only (frontend & backend) | Trace root causes across API, schema, and UI before editing |
| `@rfai-backend` | `rfai_backend/` | FastAPI routes, SQLAlchemy models, Pydantic schemas, Alembic, `seed.py` |
| `@rfai-frontend` | `rfai_frontend/rfai_web/` | React + Vite + Tailwind CSS UI, collapsible sidebar, modals |
| `@rfai-release-qa` | Repo-wide QA | Import/lint/build checks, diff safety, and `git add/commit/push` |

### Slash Commands (`.opencode/commands/`)
- **`/fix-bug <description>`** — Triage first, apply minimal fix, finish with QA checks.
  Example: `/fix-bug Tab 2 consumes lot even when qty is 0`
- **`/add-field <entity & field details>`** — Backend model/schema/migration → frontend UI → QA checks.
  Example: `/add-field Add batch_remarks (optional text) to WorkOrder and show in Tab 1`
- **`/ship-check`** — Check `git status` safety, verify backend + frontend builds, and output deploy commands.
  Example: `/ship-check Ready to deploy`

### Quick Verification Commands
```bash
# Backend import & route check (inside rfai_backend/)
.venv/bin/python -c "import app.main; print('Backend OK, routes:', len(app.main.app.routes))"

# Frontend lint & build (inside rfai_frontend/rfai_web/)
npm run lint && npm run build
```
