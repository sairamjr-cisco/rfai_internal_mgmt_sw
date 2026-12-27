from datetime import datetime
from decimal import Decimal
import uuid

from pydantic import BaseModel, ConfigDict


class ItemCreate(BaseModel):
    item_code: str
    name: str
    item_type: str
    base_uom: str
    storage_conditions: str = "TO BE VALIDATED"
    shelf_life_days: int | None = None


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    item_code: str
    name: str
    item_type: str
    base_uom: str
    storage_conditions: str
    shelf_life_days: int | None
    is_active: bool
    created_at: datetime


class PartnerCreate(BaseModel):
    partner_code: str
    name: str
    partner_type: str  # SUPPLIER / CUSTOMER
    gstin: str | None = None
    contact_email: str | None = None
    contact_phone: str | None = None
    address: str | None = None


class PartnerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    partner_code: str
    name: str
    partner_type: str
    gstin: str | None
    contact_email: str | None
    contact_phone: str | None
    address: str | None
    is_active: bool
    created_at: datetime


class StoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    store_code: str
    name: str
    description: str | None
    is_active: bool


class StorageLocationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    store_id: uuid.UUID
    location_code: str
    name: str
    location_type: str
    is_active: bool


class MachineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    machine_code: str
    name: str
    work_centre: str
    status: str
    capacity_kg_hr: Decimal | None
    is_active: bool
