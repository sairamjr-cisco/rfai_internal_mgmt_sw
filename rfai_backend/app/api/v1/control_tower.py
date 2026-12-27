from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import require_permission
from app.models.enums import BatchStatus, LotType, QcStatus, ValidationStatus
from app.models.inventory import Lot, StockLedger
from app.models.masters import BomHeader, Machine
from app.models.production import WorkOrder
from app.models.qc import QcInspection
from app.models.security import User
from app.schemas.traceability import ControlTowerSummaryOut

router = APIRouter(prefix="/api/v1", tags=["control_tower"])


@router.get("/dashboard/control-tower", response_model=ControlTowerSummaryOut)
def get_control_tower_summary(
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("control_tower:read")),
):
    bal_subq = (
        select(
            StockLedger.lot_id,
            func.coalesce(func.sum(StockLedger.qty_delta), 0).label("bal"),
        )
        .group_by(StockLedger.lot_id)
        .subquery()
    )

    lot_rows = db.execute(
        select(Lot, func.coalesce(bal_subq.c.bal, 0).label("bal")).outerjoin(
            bal_subq, Lot.id == bal_subq.c.lot_id
        )
    ).all()

    stock_totals: dict[str, Decimal] = {
        "RM": Decimal("0.000"),
        "WIP": Decimal("0.000"),
        "FG": Decimal("0.000"),
    }
    hold_lot_count = 0
    hold_kg = Decimal("0.000")
    hold_value_inr = Decimal("0.00")

    for lot, bal in lot_rows:
        bal_dec = Decimal(str(bal))
        if lot.lot_type in (LotType.RM, LotType.ADDITIVE):
            stock_totals["RM"] += bal_dec
        elif lot.lot_type == LotType.WIP:
            stock_totals["WIP"] += bal_dec
        elif lot.lot_type == LotType.FG:
            stock_totals["FG"] += bal_dec

        if lot.qc_status == QcStatus.QC_HOLD:
            hold_lot_count += 1
            hold_kg += bal_dec
            hold_value_inr += (bal_dec * lot.unit_cost).quantize(Decimal("0.01"))

    wos = db.execute(select(WorkOrder)).scalars().all()
    planned_count = sum(1 for w in wos if w.status == BatchStatus.PLANNED)
    active_count = sum(1 for w in wos if w.status in (BatchStatus.IN_PROGRESS, BatchStatus.PAUSED))
    completed_count = sum(1 for w in wos if w.status in (BatchStatus.COMPLETED, BatchStatus.CLOSED, BatchStatus.PENDING_QC))

    planned_output_kg = sum((w.planned_qty for w in wos), Decimal("0.000"))
    actual_output_kg = sum((w.actual_good_qty for w in wos), Decimal("0.000"))

    yields = [w.actual_yield_pct for w in wos if w.actual_yield_pct is not None]
    avg_actual_yield = (
        (sum(yields, Decimal("0")) / Decimal(len(yields))).quantize(Decimal("0.01"))
        if yields
        else Decimal("0.00")
    )
    total_moisture_loss_kg = sum((w.moisture_loss_kg for w in wos), Decimal("0.000"))
    total_process_loss_kg = sum((w.process_loss_kg for w in wos), Decimal("0.000"))

    approved_bom_yield = db.execute(
        select(BomHeader.expected_yield_pct)
        .where(
            BomHeader.validation_status == ValidationStatus.APPROVED,
            BomHeader.expected_yield_pct.is_not(None),
        )
        .limit(1)
    ).scalar_one_or_none()

    machines = (
        db.execute(select(Machine).where(Machine.is_active.is_(True)).order_by(Machine.machine_code))
        .scalars()
        .all()
    )

    pending_qc_count = db.execute(
        select(func.count(QcInspection.id)).where(QcInspection.status == QcStatus.QC_HOLD)
    ).scalar_one()

    return ControlTowerSummaryOut(
        stock_totals_kg=stock_totals,
        qc_hold_stock={
            "lot_count": hold_lot_count,
            "total_kg": str(hold_kg),
            "total_value_inr": str(hold_value_inr),
        },
        work_orders={
            "planned": planned_count,
            "active": active_count,
            "completed": completed_count,
            "planned_output_kg": str(planned_output_kg),
            "actual_output_kg": str(actual_output_kg),
        },
        machines=[
            {
                "id": str(m.id),
                "machine_code": m.machine_code,
                "name": m.name,
                "work_centre": m.work_centre,
                "status": m.status,
            }
            for m in machines
        ],
        yield_and_losses={
            "avg_actual_yield_pct": str(avg_actual_yield),
            "standard_yield_pct": str(approved_bom_yield) if approved_bom_yield is not None else "TO BE VALIDATED",
            "total_moisture_loss_kg": str(total_moisture_loss_kg),
            "total_process_loss_kg": str(total_process_loss_kg),
        },
        pending_qc_inspections=int(pending_qc_count),
    )
