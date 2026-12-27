from datetime import date, datetime
from decimal import Decimal
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import BatchStatus, LotType, QcStatus


class ManufacturingOrderCreate(BaseModel):
    mo_number: str | None = None
    item_id: uuid.UUID
    customer_id: uuid.UUID | None = None
    sales_order_ref: str | None = None
    planned_qty: Decimal = Field(gt=0)
    target_date: date | None = None


class ManufacturingOrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    mo_number: str
    item_id: uuid.UUID
    customer_id: uuid.UUID | None
    sales_order_ref: str | None
    planned_qty: Decimal
    status: BatchStatus
    target_date: date | None
    created_at: datetime


class WorkOrderCreate(BaseModel):
    wo_number: str | None = None
    mo_id: uuid.UUID
    machine_id: uuid.UUID
    item_id: uuid.UUID
    bom_id: uuid.UUID
    sop_id: uuid.UUID
    spec_id: uuid.UUID
    planned_qty: Decimal = Field(gt=0)


class WorkOrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    wo_number: str
    mo_id: uuid.UUID
    machine_id: uuid.UUID
    item_id: uuid.UUID
    bom_id: uuid.UUID
    sop_id: uuid.UUID
    spec_id: uuid.UUID
    planned_qty: Decimal
    actual_good_qty: Decimal
    moisture_loss_kg: Decimal
    process_loss_kg: Decimal
    waste_kg: Decimal
    byproduct_kg: Decimal
    actual_yield_pct: Decimal | None
    status: BatchStatus
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime


class WoStatusEventRequest(BaseModel):
    event_type: Literal["START", "PAUSE", "RESUME", "COMPLETE"]
    reason: str | None = None


class WoStatusEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    work_order_id: uuid.UUID
    event_type: str
    reason: str | None
    occurred_at: datetime
    created_by: uuid.UUID | None


class WoMaterialConsumeRequest(BaseModel):
    lot_id: uuid.UUID
    location_id: uuid.UUID | None = None
    qty_issued: Decimal = Field(gt=0)
    qty_returned: Decimal = Field(ge=0, default=Decimal("0.000"))


class WoMaterialConsumeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    work_order_id: uuid.UUID
    lot_id: uuid.UUID
    qty_issued: Decimal
    qty_returned: Decimal
    net_qty: Decimal
    created_at: datetime


class WoProcessLogRequest(BaseModel):
    sop_step_id: uuid.UUID | None = None
    parameter_name: str
    parameter_value: str
    uom: str | None = None


class WoProcessLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    work_order_id: uuid.UUID
    sop_step_id: uuid.UUID | None
    parameter_name: str
    parameter_value: str
    uom: str | None
    validation_status: str = "TO_BE_VALIDATED"
    logged_at: datetime


class WoCompleteRequest(BaseModel):
    good_output_qty: Decimal = Field(ge=0)
    waste_qty: Decimal = Field(ge=0, default=Decimal("0.000"))
    byproduct_qty: Decimal = Field(ge=0, default=Decimal("0.000"))
    moisture_loss_kg: Decimal = Field(ge=0, default=Decimal("0.000"))
    process_loss_kg: Decimal = Field(ge=0, default=Decimal("0.000"))
    output_lot_type: LotType | None = None
    target_location_code: str | None = None
    mfg_date: date | None = None
    expiry_date: date | None = None


class MassBalanceOut(BaseModel):
    work_order_id: uuid.UUID
    wo_number: str
    total_input_kg: Decimal
    good_output_kg: Decimal
    waste_kg: Decimal
    byproduct_kg: Decimal
    moisture_loss_kg: Decimal
    process_loss_kg: Decimal
    actual_yield_pct: Decimal | None
    output_lot_id: uuid.UUID
    output_lot_number: str
    output_lot_type: LotType
    output_qc_status: QcStatus
