from decimal import Decimal
import uuid

from pydantic import BaseModel, Field


class ConversionRatesRequest(BaseModel):
    labor_cost: Decimal = Field(ge=0, default=Decimal("0.00"))
    power_cost: Decimal = Field(ge=0, default=Decimal("0.00"))
    fuel_gas_cost: Decimal = Field(ge=0, default=Decimal("0.00"))
    packaging_cost: Decimal = Field(ge=0, default=Decimal("0.00"))
    overhead_cost: Decimal = Field(ge=0, default=Decimal("0.00"))
    byproduct_credit: Decimal = Field(ge=0, default=Decimal("0.00"))
    notes: str | None = None


class WorkOrderCostingOut(BaseModel):
    work_order_id: uuid.UUID
    wo_number: str
    total_rm_cost: Decimal
    conversion_breakdown: dict[str, Decimal]
    total_conversion_cost: Decimal
    byproduct_credit: Decimal
    total_batch_cost: Decimal
    actual_yield_kg: Decimal
    cost_per_kg_fg: Decimal | None
    validation_status: str
