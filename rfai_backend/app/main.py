from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.auth import router as auth_router
from app.api.v1.capa import router as capa_router
from app.api.v1.control_tower import router as control_tower_router
from app.api.v1.costing import router as costing_router
from app.api.v1.exports import router as exports_router
from app.api.v1.inventory import router as inventory_router
from app.api.v1.maintenance import router as maintenance_router
from app.api.v1.masters import router as masters_router
from app.api.v1.production import router as production_router
from app.api.v1.qc import router as qc_router
from app.api.v1.traceability import router as traceability_router
from app.api.v1.users import router as users_router
from app.core.config import settings

app = FastAPI(title="RFAI Manufacturing API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(masters_router)
app.include_router(inventory_router)
app.include_router(qc_router)
app.include_router(production_router)
app.include_router(traceability_router)
app.include_router(control_tower_router)
app.include_router(users_router)
app.include_router(maintenance_router)
app.include_router(capa_router)
app.include_router(costing_router)
app.include_router(exports_router)


@app.get("/api/v1/health")
def health_check():
    return {"status": "ok"}
