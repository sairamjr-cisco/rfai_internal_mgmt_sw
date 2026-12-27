from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import InspectionType, QcStatus


class QcResultItem(BaseModel):
    parameter_name: str
    measured_value: str
    expected_range: str | None = None
    passed: bool = True


class QcInspectionCreate(BaseModel):
    lot_id: uuid.UUID
    inspection_type: InspectionType = InspectionType.INCOMING
    spec_id: uuid.UUID | None = None
    remarks: str | None = None
    results: list[QcResultItem] = Field(default_factory=list)


class QcDispositionRequest(BaseModel):
    lot_id: uuid.UUID
    disposition: QcStatus
    target_location_code: str = "RM_STORE"
    spec_id: uuid.UUID | None = None
    remarks: str | None = None
    results: list[QcResultItem] = Field(default_factory=list)


class QcResultOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    parameter_name: str
    measured_value: str
    expected_range: str | None
    passed: bool


class QcInspectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    inspection_number: str
    inspection_type: InspectionType
    lot_id: uuid.UUID | None
    work_order_id: uuid.UUID | None
    spec_id: uuid.UUID | None
    status: QcStatus
    inspector_id: uuid.UUID | None
    inspected_at: datetime | None
    remarks: str | None
    created_at: datetime
    results: list[QcResultOut] = []
