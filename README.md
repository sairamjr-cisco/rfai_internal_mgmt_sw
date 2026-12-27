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
