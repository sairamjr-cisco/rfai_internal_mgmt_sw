import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, require_permission
from app.models.inventory import GrnHeader, Lot
from app.models.masters import BomHeader, Item, Machine, ProductSpec, SopHeader
from app.models.production import (
    ManufacturingOrder,
    WoMaterialConsumption,
    WoOutput,
    WoProcessLog,
    WorkOrder,
    WoStatusEvent,
)
from app.models.qc import QcInspection
from app.models.security import AuditLog, User
from app.schemas.traceability import AuditLogOut, DigitalBatchRecordOut, LotGenealogyOut

router = APIRouter(prefix="/api/v1", tags=["traceability"])


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    entity_name: str | None = None,
    entity_id: str | None = None,
    user_id: uuid.UUID | None = None,
    action: str | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("audit:read")),
):
    stmt = select(AuditLog)
    if entity_name:
        stmt = stmt.where(AuditLog.entity_name == entity_name)
    if entity_id:
        stmt = stmt.where(AuditLog.entity_id == entity_id)
    if user_id:
        stmt = stmt.where(AuditLog.user_id == user_id)
    if action:
        stmt = stmt.where(AuditLog.action == action)

    return (
        db.execute(stmt.order_by(AuditLog.created_at.desc()).offset(offset).limit(limit))
        .scalars()
        .all()
    )


@router.get("/traceability/lot/{lot_number}", response_model=LotGenealogyOut)
def trace_lot_genealogy(
    lot_number: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    lot = db.execute(select(Lot).where(Lot.lot_number == lot_number)).scalar_one_or_none()
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lot not found")

    item = db.get(Item, lot.item_id)

    # Forward trace: where was this lot consumed?
    consumptions = db.execute(
        select(WoMaterialConsumption, WorkOrder)
        .join(WorkOrder, WorkOrder.id == WoMaterialConsumption.work_order_id)
        .where(WoMaterialConsumption.lot_id == lot.id)
    ).all()

    consumed_in_batches = []
    produced_downstream_lots = []
    for cons, wo in consumptions:
        consumed_in_batches.append(
            {
                "work_order_id": str(wo.id),
                "wo_number": wo.wo_number,
                "status": wo.status.value,
                "net_qty_kg": str(cons.net_qty),
            }
        )
        out_rows = db.execute(
            select(WoOutput, Lot)
            .join(Lot, Lot.id == WoOutput.lot_id)
            .where(WoOutput.work_order_id == wo.id)
        ).all()
        for out_rec, out_lot in out_rows:
            produced_downstream_lots.append(
                {
                    "lot_id": str(out_lot.id),
                    "lot_number": out_lot.lot_number,
                    "lot_type": out_lot.lot_type.value,
                    "qc_status": out_lot.qc_status.value,
                    "qty_kg": str(out_rec.qty_kg),
                    "from_wo_number": wo.wo_number,
                }
            )

    # Backward trace: how was this lot created?
    backward_trace: dict = {}
    if lot.source_grn_id:
        grn = db.get(GrnHeader, lot.source_grn_id)
        if grn:
            backward_trace["source_grn"] = {
                "grn_id": str(grn.id),
                "grn_number": grn.grn_number,
                "received_at": grn.received_at.isoformat(),
                "vehicle_number": grn.vehicle_number,
                "invoice_number": grn.invoice_number,
            }

    if lot.source_batch_id:
        wo = db.get(WorkOrder, lot.source_batch_id)
        if wo:
            machine = db.get(Machine, wo.machine_id)
            bom = db.get(BomHeader, wo.bom_id)
            sop = db.get(SopHeader, wo.sop_id)
            spec = db.get(ProductSpec, wo.spec_id)
            input_rows = db.execute(
                select(WoMaterialConsumption, Lot, Item)
                .join(Lot, Lot.id == WoMaterialConsumption.lot_id)
                .join(Item, Item.id == Lot.item_id)
                .where(WoMaterialConsumption.work_order_id == wo.id)
            ).all()
            backward_trace["source_work_order"] = {
                "work_order_id": str(wo.id),
                "wo_number": wo.wo_number,
                "machine_code": machine.machine_code if machine else None,
                "bom": f"{bom.bom_code} v{bom.version}" if bom else None,
                "sop": f"{sop.sop_number} v{sop.version}" if sop else None,
                "spec": f"{spec.spec_code} v{spec.version}" if spec else None,
                "consumed_lots": [
                    {
                        "lot_number": in_lot.lot_number,
                        "lot_type": in_lot.lot_type.value,
                        "item_code": in_item.item_code,
                        "item_name": in_item.name,
                        "net_qty_kg": str(in_cons.net_qty),
                    }
                    for in_cons, in_lot, in_item in input_rows
                ],
            }

    return LotGenealogyOut(
        lot={
            "id": str(lot.id),
            "lot_number": lot.lot_number,
            "lot_type": lot.lot_type.value,
            "qc_status": lot.qc_status.value,
            "item_code": item.item_code if item else None,
            "item_name": item.name if item else None,
            "unit_cost": str(lot.unit_cost),
        },
        forward_trace={
            "consumed_in_batches": consumed_in_batches,
            "produced_downstream_lots": produced_downstream_lots,
        },
        backward_trace=backward_trace,
    )


@router.get("/batches/{wo_id}/digital-record", response_model=DigitalBatchRecordOut)
def get_digital_batch_record(
    wo_id: uuid.UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    wo = db.get(WorkOrder, wo_id)
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work Order not found")

    mo = db.get(ManufacturingOrder, wo.mo_id)
    machine = db.get(Machine, wo.machine_id)
    item = db.get(Item, wo.item_id)
    bom = db.get(BomHeader, wo.bom_id)
    sop = db.get(SopHeader, wo.sop_id)
    spec = db.get(ProductSpec, wo.spec_id)

    events = (
        db.execute(
            select(WoStatusEvent)
            .where(WoStatusEvent.work_order_id == wo.id)
            .order_by(WoStatusEvent.occurred_at.asc())
        )
        .scalars()
        .all()
    )

    consumptions = db.execute(
        select(WoMaterialConsumption, Lot, Item)
        .join(Lot, Lot.id == WoMaterialConsumption.lot_id)
        .join(Item, Item.id == Lot.item_id)
        .where(WoMaterialConsumption.work_order_id == wo.id)
    ).all()

    process_logs = (
        db.execute(
            select(WoProcessLog)
            .where(WoProcessLog.work_order_id == wo.id)
            .order_by(WoProcessLog.logged_at.asc())
        )
        .scalars()
        .all()
    )

    qc_list = (
        db.execute(
            select(QcInspection)
            .where(QcInspection.work_order_id == wo.id)
            .order_by(QcInspection.created_at.asc())
        )
        .scalars()
        .all()
    )

    outputs = db.execute(
        select(WoOutput, Lot)
        .join(Lot, Lot.id == WoOutput.lot_id)
        .where(WoOutput.work_order_id == wo.id)
    ).all()

    total_input_kg = sum((c.net_qty for c, _, _ in consumptions), 0)

    return DigitalBatchRecordOut(
        work_order={
            "id": str(wo.id),
            "wo_number": wo.wo_number,
            "status": wo.status.value,
            "machine_code": machine.machine_code if machine else None,
            "machine_name": machine.name if machine else None,
            "item_code": item.item_code if item else None,
            "item_name": item.name if item else None,
            "planned_qty": str(wo.planned_qty),
            "started_at": wo.started_at.isoformat() if wo.started_at else None,
            "completed_at": wo.completed_at.isoformat() if wo.completed_at else None,
        },
        manufacturing_order={
            "id": str(mo.id) if mo else None,
            "mo_number": mo.mo_number if mo else None,
            "sales_order_ref": mo.sales_order_ref if mo else None,
            "customer_id": str(mo.customer_id) if mo and mo.customer_id else None,
        },
        locked_bom={
            "id": str(bom.id) if bom else None,
            "bom_code": bom.bom_code if bom else None,
            "version": bom.version if bom else None,
            "validation_status": bom.validation_status.value if bom else None,
        },
        locked_sop={
            "id": str(sop.id) if sop else None,
            "sop_number": sop.sop_number if sop else None,
            "title": sop.title if sop else None,
            "version": sop.version if sop else None,
        },
        locked_spec={
            "id": str(spec.id) if spec else None,
            "spec_code": spec.spec_code if spec else None,
            "version": spec.version if spec else None,
            "validation_status": spec.validation_status.value if spec else None,
        },
        status_events=[
            {
                "event_type": e.event_type,
                "reason": e.reason,
                "occurred_at": e.occurred_at.isoformat(),
            }
            for e in events
        ],
        consumed_materials=[
            {
                "lot_id": str(lot.id),
                "lot_number": lot.lot_number,
                "item_code": it.item_code,
                "item_name": it.name,
                "qty_issued": str(cons.qty_issued),
                "qty_returned": str(cons.qty_returned),
                "net_qty": str(cons.net_qty),
                "unit_cost": str(lot.unit_cost),
            }
            for cons, lot, it in consumptions
        ],
        process_logs=[
            {
                "parameter_name": p.parameter_name,
                "parameter_value": p.parameter_value,
                "uom": p.uom,
                "logged_at": p.logged_at.isoformat(),
            }
            for p in process_logs
        ],
        mass_balance={
            "total_input_kg": str(total_input_kg),
            "actual_good_qty": str(wo.actual_good_qty),
            "moisture_loss_kg": str(wo.moisture_loss_kg),
            "process_loss_kg": str(wo.process_loss_kg),
            "waste_kg": str(wo.waste_kg),
            "byproduct_kg": str(wo.byproduct_kg),
            "actual_yield_pct": str(wo.actual_yield_pct) if wo.actual_yield_pct is not None else None,
        },
        qc_inspections=[
            {
                "id": str(q.id),
                "inspection_number": q.inspection_number,
                "inspection_type": q.inspection_type.value,
                "status": q.status.value,
                "remarks": q.remarks,
            }
            for q in qc_list
        ],
        outputs=[
            {
                "lot_id": str(out_lot.id),
                "lot_number": out_lot.lot_number,
                "output_type": out_rec.output_type,
                "qty_kg": str(out_rec.qty_kg),
                "qc_status": out_lot.qc_status.value,
            }
            for out_rec, out_lot in outputs
        ],
    )
