from datetime import date, datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict


class DeviationCreate(BaseModel):
    deviation_code: str | None = None
    source_type: Literal["LOT", "WORK_ORDER", "EQUIPMENT", "PROCESS_PARAM"]
    source_id: str
    severity: Literal["MINOR", "MAJOR", "CRITICAL"]
    description: str
    root_cause: str | None = None


class DeviationUpdate(BaseModel):
    root_cause: str | None = None
    status: Literal["OPEN", "INVESTIGATING", "CAPA_PENDING", "CLOSED"] | None = None
    severity: Literal["MINOR", "MAJOR", "CRITICAL"] | None = None


class DeviationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    deviation_code: str
    source_type: str
    source_id: str
    severity: str
    description: str
    root_cause: str | None
    status: str
    raised_by: uuid.UUID | None
    closed_at: datetime | None
    created_at: datetime


class CapaActionCreate(BaseModel):
    deviation_id: uuid.UUID
    action_type: Literal["CORRECTIVE", "PREVENTIVE"]
    description: str
    owner_id: uuid.UUID | None = None
    due_date: date | None = None


class CapaActionUpdate(BaseModel):
    status: Literal["OPEN", "IN_PROGRESS", "VERIFIED", "CLOSED"] | None = None
    verification_notes: str | None = None
    owner_id: uuid.UUID | None = None
    due_date: date | None = None


class CapaActionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    deviation_id: uuid.UUID
    action_type: str
    description: str
    owner_id: uuid.UUID | None
    due_date: date | None
    completed_at: datetime | None
    verification_notes: str | None
    status: str
    created_at: datetime
