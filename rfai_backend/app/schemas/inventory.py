from datetime import date, datetime
from decimal import Decimal
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import LotType, QcStatus


class PoLineCreate(BaseModel):
    item_id: uuid.UUID
    ordered_qty: Decimal = Field(gt=0)
    uom: str
    unit_price: Decimal = Field(ge=0)


class PurchaseOrderCreate(BaseModel):
    po_number: str | None = None
    supplier_id: uuid.UUID
    order_date: date
    expected_date: date | None = None
    lines: list[PoLineCreate] = Field(min_length=1)


class PoLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    item_id: uuid.UUID
    ordered_qty: Decimal
    received_qty: Decimal
    uom: str
    unit_price: Decimal


class PurchaseOrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    po_number: str
    supplier_id: uuid.UUID
    order_date: date
    expected_date: date | None
    status: str
    created_at: datetime
    lines: list[PoLineOut] = []


class GrnLineCreate(BaseModel):
    po_line_id: uuid.UUID | None = None
    item_id: uuid.UUID
    received_qty: Decimal = Field(gt=0)
    uom: str
    unit_cost: Decimal = Field(ge=0, default=Decimal("0.0000"))
    lot_type: LotType = LotType.RM
    mfg_date: date | None = None
    expiry_date: date | None = None


class GrnCreate(BaseModel):
    grn_number: str | None = None
    po_id: uuid.UUID | None = None
    supplier_id: uuid.UUID
    store_id: uuid.UUID
    vehicle_number: str | None = None
    invoice_number: str | None = None
    lines: list[GrnLineCreate] = Field(min_length=1)


class GrnLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    item_id: uuid.UUID
    lot_id: uuid.UUID | None
    received_qty: Decimal
    uom: str
    unit_cost: Decimal


class GrnOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    grn_number: str
    po_id: uuid.UUID | None
    supplier_id: uuid.UUID
    store_id: uuid.UUID
    received_at: datetime
    vehicle_number: str | None
    invoice_number: str | None
    status: str
    lines: list[GrnLineOut] = []


class LotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    lot_number: str
    barcode_value: str | None
    item_id: uuid.UUID
    lot_type: LotType
    qc_status: QcStatus
    source_grn_id: uuid.UUID | None
    source_batch_id: uuid.UUID | None
    mfg_date: date | None
    expiry_date: date | None
    unit_cost: Decimal
    available_qty_kg: Decimal = Decimal("0.000")
    created_at: datetime


class MaterialIssueRequest(BaseModel):
    lot_id: uuid.UUID
    from_location_id: uuid.UUID
    to_location_id: uuid.UUID | None = None
    qty: Decimal = Field(gt=0)
    ref_doc_type: str = "WORK_ORDER"
    ref_doc_id: uuid.UUID


class MaterialReturnRequest(BaseModel):
    lot_id: uuid.UUID
    to_location_id: uuid.UUID
    qty: Decimal = Field(gt=0)
    ref_doc_type: str = "WORK_ORDER_RETURN"
    ref_doc_id: uuid.UUID


class StockAdjustmentRequest(BaseModel):
    lot_id: uuid.UUID
    location_id: uuid.UUID
    qty_delta: Decimal
    reason: str = Field(min_length=3, max_length=500)


class StockAdjustmentApprove(BaseModel):
    approve: bool = True
    remarks: str | None = None


class StockAdjustmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    adjustment_number: str
    lot_id: uuid.UUID
    location_id: uuid.UUID
    qty_delta: Decimal
    reason: str
    status: str
    requested_by: uuid.UUID
    approved_by: uuid.UUID | None
    approved_at: datetime | None
    created_at: datetime


class StockLedgerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    lot_id: uuid.UUID
    location_id: uuid.UUID
    txn_type: str
    qty_delta: Decimal
    ref_doc_type: str
    ref_doc_id: uuid.UUID
    created_at: datetime
    created_by: uuid.UUID | None
