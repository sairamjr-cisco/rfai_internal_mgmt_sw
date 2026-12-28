from datetime import date, datetime
from decimal import Decimal
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field


class EquipmentCreate(BaseModel):
    equipment_code: str
    name: str
    line_code: str | None = None
    asset_type: str
    status: Literal["OPERATIONAL", "MAINTENANCE", "OUT_OF_SERVICE"] = "OPERATIONAL"
    last_pm_date: date | None = None
    next_pm_date: date | None = None


class EquipmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    equipment_code: str
    name: str
    line_code: str | None
    asset_type: str
    status: str
    last_pm_date: date | None
    next_pm_date: date | None
    is_active: bool
    created_at: datetime


class MaintenanceLogCreate(BaseModel):
    equipment_id: uuid.UUID
    maintenance_type: Literal["PREVENTIVE", "BREAKDOWN"]
    description: str
    downtime_minutes: int = Field(ge=0, default=0)
    cost: Decimal = Field(ge=0, default=Decimal("0.00"))
    performed_by: str | None = None
    status: Literal["OPEN", "IN_PROGRESS", "COMPLETED"] = "OPEN"


class MaintenanceLogStatusUpdate(BaseModel):
    status: Literal["OPEN", "IN_PROGRESS", "COMPLETED"]
    downtime_minutes: int | None = Field(default=None, ge=0)
    cost: Decimal | None = Field(default=None, ge=0)
    performed_by: str | None = None


class MaintenanceLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    equipment_id: uuid.UUID
    maintenance_type: str
    description: str
    downtime_minutes: int
    cost: Decimal
    performed_by: str | None
    status: str
    performed_at: datetime
    created_at: datetime


class CalibrationCreate(BaseModel):
    equipment_id: uuid.UUID
    parameter_name: str
    reference_standard: str
    measured_value: str
    tolerance: str
    result: Literal["PASS", "FAIL"]
    next_due_date: date | None = None
    certificate_ref: str | None = None


class CalibrationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    equipment_id: uuid.UUID
    parameter_name: str
    reference_standard: str
    measured_value: str
    tolerance: str
    result: str
    calibrated_at: datetime
    next_due_date: date | None
    certificate_ref: str | None
    created_at: datetime
