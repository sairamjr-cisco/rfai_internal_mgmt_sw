from decimal import Decimal
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import get_current_user, get_user_roles_and_permissions
from app.models.costing import WoConversionCost
from app.models.inventory import Lot
from app.models.production import WoMaterialConsumption, WorkOrder
from app.models.security import User
from app.schemas.costing import ConversionRatesRequest, WorkOrderCostingOut

router = APIRouter(prefix="/api/v1/costing", tags=["costing"])


def _require_costing_write(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    _, perms = get_user_roles_and_permissions(db, current_user.id)
    if "masters:write" not in perms and "accounts:read" not in perms:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires masters:write or accounts:read permission",
        )
    return current_user


def _build_wo_costing(db: Session, wo: WorkOrder) -> WorkOrderCostingOut:
    rows = db.execute(
        select(WoMaterialConsumption.net_qty, Lot.unit_cost)
        .join(Lot, Lot.id == WoMaterialConsumption.lot_id)
        .where(WoMaterialConsumption.work_order_id == wo.id)
    ).all()

    total_rm_cost = Decimal("0.00")
    missing_rate = len(rows) == 0
    for net_qty, unit_cost in rows:
        q = Decimal(str(net_qty))
        c = Decimal(str(unit_cost))
        if c <= 0:
            missing_rate = True
        total_rm_cost += (q * c).quantize(Decimal("0.01"))

    conv = db.execute(
        select(WoConversionCost).where(WoConversionCost.work_order_id == wo.id)
    ).scalar_one_or_none()

    if conv is None:
        missing_rate = True
        breakdown = {
            "labor_cost": Decimal("0.00"),
            "power_cost": Decimal("0.00"),
            "fuel_gas_cost": Decimal("0.00"),
            "packaging_cost": Decimal("0.00"),
            "overhead_cost": Decimal("0.00"),
        }
        byproduct_credit = Decimal("0.00")
    else:
        breakdown = {
            "labor_cost": Decimal(str(conv.labor_cost)),
            "power_cost": Decimal(str(conv.power_cost)),
            "fuel_gas_cost": Decimal(str(conv.fuel_gas_cost)),
            "packaging_cost": Decimal(str(conv.packaging_cost)),
            "overhead_cost": Decimal(str(conv.overhead_cost)),
        }
        byproduct_credit = Decimal(str(conv.byproduct_credit))

    total_conversion_cost = sum(breakdown.values(), Decimal("0.00"))
    total_batch_cost = (total_rm_cost + total_conversion_cost - byproduct_credit).quantize(Decimal("0.01"))
    actual_yield_kg = Decimal(str(wo.actual_good_qty))
    cost_per_kg_fg = (
        (total_batch_cost / actual_yield_kg).quantize(Decimal("0.01"))
        if actual_yield_kg > 0
        else None
    )

    return WorkOrderCostingOut(
        work_order_id=wo.id,
        wo_number=wo.wo_number,
        total_rm_cost=total_rm_cost,
        conversion_breakdown=breakdown,
        total_conversion_cost=total_conversion_cost,
        byproduct_credit=byproduct_credit,
        total_batch_cost=total_batch_cost,
        actual_yield_kg=actual_yield_kg,
        cost_per_kg_fg=cost_per_kg_fg,
        validation_status="TO_BE_VALIDATED" if missing_rate else "VALIDATED",
    )


@router.get("/wo/{wo_id}", response_model=WorkOrderCostingOut)
def get_work_order_costing(
    wo_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    wo = db.get(WorkOrder, wo_id)
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work Order not found")
    return _build_wo_costing(db, wo)


@router.post("/wo/{wo_id}/rates", response_model=WorkOrderCostingOut)
def upsert_work_order_conversion_rates(
    wo_id: uuid.UUID,
    payload: ConversionRatesRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_costing_write),
):
    wo = db.get(WorkOrder, wo_id)
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work Order not found")

    conv = db.execute(
        select(WoConversionCost).where(WoConversionCost.work_order_id == wo.id)
    ).scalar_one_or_none()

    action = "UPDATE" if conv else "CREATE"
    if not conv:
        conv = WoConversionCost(work_order_id=wo.id, created_by=current_user.id)
        db.add(conv)

    conv.labor_cost = payload.labor_cost
    conv.power_cost = payload.power_cost
    conv.fuel_gas_cost = payload.fuel_gas_cost
    conv.packaging_cost = payload.packaging_cost
    conv.overhead_cost = payload.overhead_cost
    conv.byproduct_credit = payload.byproduct_credit
    conv.notes = payload.notes
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="wo_conversion_costs",
        entity_id=str(conv.id),
        action=action,
        new_value={
            "wo_number": wo.wo_number,
            "labor_cost": str(conv.labor_cost),
            "power_cost": str(conv.power_cost),
            "fuel_gas_cost": str(conv.fuel_gas_cost),
            "packaging_cost": str(conv.packaging_cost),
            "overhead_cost": str(conv.overhead_cost),
            "byproduct_credit": str(conv.byproduct_credit),
        },
    )
    db.commit()
    return _build_wo_costing(db, wo)
