from datetime import datetime
from decimal import Decimal
from typing import Any
import uuid

from pydantic import BaseModel, ConfigDict


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID | None
    entity_name: str
    entity_id: str
    action: str
    old_value: Any = None
    new_value: Any = None
    reason: str | None
    created_at: datetime


class LotGenealogyOut(BaseModel):
    lot: dict[str, Any]
    forward_trace: dict[str, Any]
    backward_trace: dict[str, Any]


class DigitalBatchRecordOut(BaseModel):
    work_order: dict[str, Any]
    manufacturing_order: dict[str, Any]
    locked_bom: dict[str, Any]
    locked_sop: dict[str, Any]
    locked_spec: dict[str, Any]
    status_events: list[dict[str, Any]]
    consumed_materials: list[dict[str, Any]]
    process_logs: list[dict[str, Any]]
    mass_balance: dict[str, Any]
    qc_inspections: list[dict[str, Any]]
    outputs: list[dict[str, Any]]


class ControlTowerSummaryOut(BaseModel):
    stock_totals_kg: dict[str, Decimal]
    qc_hold_stock: dict[str, Any]
    work_orders: dict[str, Any]
    machines: list[dict[str, Any]]
    yield_and_losses: dict[str, Any]
    pending_qc_inspections: int
