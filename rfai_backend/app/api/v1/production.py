from datetime import datetime, timezone
from decimal import Decimal
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import (
    get_current_user,
    get_user_roles_and_permissions,
    require_permission,
)
from app.models.enums import (
    BatchStatus,
    InspectionType,
    LotType,
    QcStatus,
    ValidationStatus,
)
from app.models.inventory import Lot, StockLedger
from app.models.masters import BomHeader, Item, Machine, ProductSpec, SopHeader, StorageLocation
from app.models.production import (
    ManufacturingOrder,
    WoMaterialConsumption,
    WoOutput,
    WoProcessLog,
    WorkOrder,
    WoStatusEvent,
)
from app.models.qc import QcInspection
from app.models.security import User
from app.schemas.production import (
    ManufacturingOrderCreate,
    ManufacturingOrderOut,
    MassBalanceOut,
    WoCompleteRequest,
    WoMaterialConsumeOut,
    WoMaterialConsumeRequest,
    WoProcessLogOut,
    WoProcessLogRequest,
    WorkOrderCreate,
    WorkOrderOut,
    WoStatusEventOut,
    WoStatusEventRequest,
)
from app.services.idempotency import get_cached_idempotent_response, save_idempotent_response

router = APIRouter(prefix="/api/v1", tags=["production"])


def _require_production_or_masters(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    _, perms = get_user_roles_and_permissions(db, current_user.id)
    if "production:execute" not in perms and "masters:write" not in perms:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires production:execute or masters:write permission",
        )
    return current_user


@router.post("/mo", response_model=ManufacturingOrderOut, status_code=status.HTTP_201_CREATED)
def create_manufacturing_order(
    payload: ManufacturingOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_production_or_masters),
):
    item = db.get(Item, payload.item_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")

    mo_num = payload.mo_number or f"MO-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    if db.execute(select(ManufacturingOrder).where(ManufacturingOrder.mo_number == mo_num)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="MO number already exists")

    mo = ManufacturingOrder(
        mo_number=mo_num,
        item_id=payload.item_id,
        customer_id=payload.customer_id,
        sales_order_ref=payload.sales_order_ref,
        planned_qty=payload.planned_qty,
        target_date=payload.target_date,
        created_by=current_user.id,
    )
    db.add(mo)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="manufacturing_orders",
        entity_id=str(mo.id),
        action="CREATE",
        new_value={"mo_number": mo.mo_number, "planned_qty": str(mo.planned_qty)},
    )
    db.commit()
    db.refresh(mo)
    return mo


@router.get("/mo", response_model=list[ManufacturingOrderOut])
def list_manufacturing_orders(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(select(ManufacturingOrder).order_by(ManufacturingOrder.created_at.desc()))
        .scalars()
        .all()
    )


@router.post("/wo", response_model=WorkOrderOut, status_code=status.HTTP_201_CREATED)
def create_work_order(
    payload: WorkOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_production_or_masters),
):
    mo = db.get(ManufacturingOrder, payload.mo_id)
    machine = db.get(Machine, payload.machine_id)
    item = db.get(Item, payload.item_id)
    bom = db.get(BomHeader, payload.bom_id)
    sop = db.get(SopHeader, payload.sop_id)
    spec = db.get(ProductSpec, payload.spec_id)

    if not all([mo, machine, item, bom, sop, spec]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="One or more referenced entities (MO, Machine, Item, BOM, SOP, Spec) not found",
        )

    wo_num = payload.wo_number or f"WO-{machine.machine_code}-{datetime.now(timezone.utc).strftime('%y%m%d%H%M%S')}"
    if db.execute(select(WorkOrder).where(WorkOrder.wo_number == wo_num)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="WO number already exists")

    wo = WorkOrder(
        wo_number=wo_num,
        mo_id=mo.id,
        machine_id=machine.id,
        item_id=item.id,
        bom_id=bom.id,
        sop_id=sop.id,
        spec_id=spec.id,
        planned_qty=payload.planned_qty,
        created_by=current_user.id,
    )
    db.add(wo)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="work_orders",
        entity_id=str(wo.id),
        action="CREATE",
        new_value={
            "wo_number": wo.wo_number,
            "machine_code": machine.machine_code,
            "locked_bom_id": str(bom.id),
            "locked_sop_id": str(sop.id),
            "locked_spec_id": str(spec.id),
        },
    )
    db.commit()
    db.refresh(wo)
    return wo


@router.get("/wo", response_model=list[WorkOrderOut])
def list_work_orders(
    status_filter: BatchStatus | None = None,
    machine_id: uuid.UUID | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(WorkOrder)
    if status_filter:
        stmt = stmt.where(WorkOrder.status == status_filter)
    if machine_id:
        stmt = stmt.where(WorkOrder.machine_id == machine_id)
    return db.execute(stmt.order_by(WorkOrder.created_at.desc())).scalars().all()


@router.post("/wo/{wo_id}/status", response_model=WoStatusEventOut)
def record_wo_status_event(
    wo_id: uuid.UUID,
    payload: WoStatusEventRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("production:execute")),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    endpoint = f"POST /api/v1/wo/{wo_id}/status"
    cached = get_cached_idempotent_response(db, idempotency_key, endpoint)
    if cached is not None:
        return cached

    wo = db.execute(select(WorkOrder).where(WorkOrder.id == wo_id).with_for_update()).scalar_one_or_none()
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work Order not found")

    prev_status = wo.status
    now = datetime.now(timezone.utc)

    status_map = {
        "START": BatchStatus.IN_PROGRESS,
        "PAUSE": BatchStatus.PAUSED,
        "RESUME": BatchStatus.IN_PROGRESS,
        "COMPLETE": BatchStatus.COMPLETED,
    }
    wo.status = status_map[payload.event_type]
    if payload.event_type == "START" and not wo.started_at:
        wo.started_at = now
    if payload.event_type == "COMPLETE":
        wo.completed_at = now

    evt = WoStatusEvent(
        work_order_id=wo.id,
        event_type=payload.event_type,
        reason=payload.reason,
        occurred_at=now,
        created_by=current_user.id,
    )
    db.add(evt)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="work_orders",
        entity_id=str(wo.id),
        action=f"WO_{payload.event_type}",
        old_value={"status": prev_status.value},
        new_value={"status": wo.status.value},
        reason=payload.reason,
    )

    resp = WoStatusEventOut.model_validate(evt).model_dump(mode="json")
    save_idempotent_response(db, idempotency_key, endpoint, current_user.id, status.HTTP_200_OK, resp)
    db.commit()
    db.refresh(evt)
    return evt


@router.post("/wo/{wo_id}/consume", response_model=WoMaterialConsumeOut, status_code=status.HTTP_201_CREATED)
def consume_material(
    wo_id: uuid.UUID,
    payload: WoMaterialConsumeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("production:execute")),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    endpoint = f"POST /api/v1/wo/{wo_id}/consume"
    cached = get_cached_idempotent_response(db, idempotency_key, endpoint)
    if cached is not None:
        return cached

    wo = db.get(WorkOrder, wo_id)
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work Order not found")

    lot = db.execute(select(Lot).where(Lot.id == payload.lot_id).with_for_update()).scalar_one_or_none()
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lot not found")

    if lot.qc_status in (QcStatus.QC_HOLD, QcStatus.REJECTED, QcStatus.REWORK):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Blocked: Lot {lot.lot_number} has QC status {lot.qc_status.value}",
        )

    net_qty = payload.qty_issued - payload.qty_returned
    if net_qty <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Net consumed quantity (qty_issued - qty_returned) must be greater than 0",
        )

    # Determine location & verify positive balance
    target_location_id = payload.location_id
    if target_location_id is None:
        loc_row = db.execute(
            select(StockLedger.location_id, func.sum(StockLedger.qty_delta).label("bal"))
            .where(StockLedger.lot_id == lot.id)
            .group_by(StockLedger.location_id)
            .having(func.sum(StockLedger.qty_delta) >= net_qty)
            .order_by(func.sum(StockLedger.qty_delta).desc())
        ).first()
        if loc_row:
            target_location_id = loc_row[0]
        else:
            total_bal = Decimal(
                str(
                    db.execute(
                        select(func.coalesce(func.sum(StockLedger.qty_delta), 0)).where(
                            StockLedger.lot_id == lot.id
                        )
                    ).scalar_one()
                )
            )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient stock for Lot {lot.lot_number}: available {total_bal}, requested {net_qty}",
            )
    else:
        loc_bal = Decimal(
            str(
                db.execute(
                    select(func.coalesce(func.sum(StockLedger.qty_delta), 0)).where(
                        StockLedger.lot_id == lot.id,
                        StockLedger.location_id == target_location_id,
                    )
                ).scalar_one()
            )
        )
        if loc_bal < net_qty:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient stock at location: available {loc_bal}, requested {net_qty}",
            )

    consumption = WoMaterialConsumption(
        work_order_id=wo.id,
        lot_id=lot.id,
        qty_issued=payload.qty_issued,
        qty_returned=payload.qty_returned,
        net_qty=net_qty,
        created_by=current_user.id,
    )
    db.add(consumption)
    db.flush()

    db.add(
        StockLedger(
            lot_id=lot.id,
            location_id=target_location_id,
            txn_type="PROD_ISSUE",
            qty_delta=-net_qty,
            ref_doc_type="WORK_ORDER",
            ref_doc_id=wo.id,
            created_by=current_user.id,
        )
    )

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="wo_material_consumptions",
        entity_id=str(consumption.id),
        action="CONSUME",
        new_value={
            "wo_number": wo.wo_number,
            "lot_number": lot.lot_number,
            "net_qty": str(net_qty),
        },
    )

    resp = WoMaterialConsumeOut.model_validate(consumption).model_dump(mode="json")
    save_idempotent_response(
        db, idempotency_key, endpoint, current_user.id, status.HTTP_201_CREATED, resp
    )
    db.commit()
    db.refresh(consumption)
    return consumption


@router.post("/wo/{wo_id}/parameters", response_model=WoProcessLogOut, status_code=status.HTTP_201_CREATED)
def log_process_parameter(
    wo_id: uuid.UUID,
    payload: WoProcessLogRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("production:execute")),
):
    wo = db.get(WorkOrder, wo_id)
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work Order not found")

    spec = db.get(ProductSpec, wo.spec_id)
    validation_status = "TO_BE_VALIDATED"
    if spec and spec.validation_status == ValidationStatus.APPROVED and isinstance(spec.parameters_json, list):
        for param in spec.parameters_json:
            if (
                isinstance(param, dict)
                and param.get("name") == payload.parameter_name
                and (param.get("min") is not None or param.get("max") is not None)
            ):
                validation_status = "APPROVED"
                break

    entry = WoProcessLog(
        work_order_id=wo.id,
        sop_step_id=payload.sop_step_id,
        parameter_name=payload.parameter_name,
        parameter_value=payload.parameter_value,
        uom=payload.uom,
        created_by=current_user.id,
    )
    db.add(entry)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="wo_process_logs",
        entity_id=str(entry.id),
        action="LOG_PARAM",
        new_value={
            "wo_number": wo.wo_number,
            "parameter_name": payload.parameter_name,
            "parameter_value": payload.parameter_value,
            "validation_status": validation_status,
        },
    )
    db.commit()
    db.refresh(entry)

    out = WoProcessLogOut.model_validate(entry)
    out.validation_status = validation_status
    return out


@router.post("/wo/{wo_id}/complete", response_model=MassBalanceOut)
def complete_work_order(
    wo_id: uuid.UUID,
    payload: WoCompleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("production:execute")),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    endpoint = f"POST /api/v1/wo/{wo_id}/complete"
    cached = get_cached_idempotent_response(db, idempotency_key, endpoint)
    if cached is not None:
        return cached

    wo = db.execute(select(WorkOrder).where(WorkOrder.id == wo_id).with_for_update()).scalar_one_or_none()
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work Order not found")

    machine = db.get(Machine, wo.machine_id)
    total_input_kg = Decimal(
        str(
            db.execute(
                select(func.coalesce(func.sum(WoMaterialConsumption.net_qty), 0)).where(
                    WoMaterialConsumption.work_order_id == wo.id
                )
            ).scalar_one()
        )
    )

    actual_yield_pct: Decimal | None = None
    if total_input_kg > 0:
        actual_yield_pct = ((payload.good_output_qty / total_input_kg) * Decimal("100")).quantize(
            Decimal("0.01")
        )

    now = datetime.now(timezone.utc)
    wo.actual_good_qty = payload.good_output_qty
    wo.waste_kg = payload.waste_qty
    wo.byproduct_kg = payload.byproduct_qty
    wo.moisture_loss_kg = payload.moisture_loss_kg
    wo.process_loss_kg = payload.process_loss_kg
    wo.actual_yield_pct = actual_yield_pct
    wo.status = BatchStatus.COMPLETED
    if not wo.started_at:
        wo.started_at = now
    wo.completed_at = now

    is_packing = machine is not None and machine.machine_code.upper().startswith("PACK")
    output_lot_type = payload.output_lot_type or (LotType.FG if is_packing else LotType.WIP)
    lot_prefix = "FG" if output_lot_type == LotType.FG else "WIP"
    output_lot_number = f"{lot_prefix}-{wo.wo_number}"

    if db.execute(select(Lot.id).where(Lot.lot_number == output_lot_number)).scalar_one_or_none():
        output_lot_number = f"{output_lot_number}-{str(uuid.uuid4())[:4].upper()}"

    # Compute weighted unit cost from consumed lots
    consumed_rows = db.execute(
        select(WoMaterialConsumption.net_qty, Lot.unit_cost)
        .join(Lot, Lot.id == WoMaterialConsumption.lot_id)
        .where(WoMaterialConsumption.work_order_id == wo.id)
    ).all()
    total_rm_cost = sum((Decimal(str(q)) * Decimal(str(c)) for q, c in consumed_rows), Decimal("0"))
    unit_cost = (
        (total_rm_cost / payload.good_output_qty).quantize(Decimal("0.0001"))
        if payload.good_output_qty > 0
        else Decimal("0.0000")
    )

    output_lot = Lot(
        lot_number=output_lot_number,
        barcode_value=None,
        item_id=wo.item_id,
        lot_type=output_lot_type,
        qc_status=QcStatus.QC_HOLD,
        source_batch_id=wo.id,
        mfg_date=payload.mfg_date or now.date(),
        expiry_date=payload.expiry_date,
        unit_cost=unit_cost,
        created_by=current_user.id,
    )
    db.add(output_lot)
    db.flush()

    db.add(
        WoOutput(
            work_order_id=wo.id,
            lot_id=output_lot.id,
            output_type=output_lot_type.value,
            qty_kg=payload.good_output_qty,
            created_by=current_user.id,
        )
    )

    loc_code = payload.target_location_code or "QUARANTINE"
    target_loc = db.execute(
        select(StorageLocation).where(StorageLocation.location_code == loc_code)
    ).scalar_one_or_none()
    if not target_loc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Storage location '{loc_code}' not found",
        )

    if payload.good_output_qty > 0:
        db.add(
            StockLedger(
                lot_id=output_lot.id,
                location_id=target_loc.id,
                txn_type="PROD_OUTPUT",
                qty_delta=payload.good_output_qty,
                ref_doc_type="WORK_ORDER",
                ref_doc_id=wo.id,
                created_by=current_user.id,
            )
        )

    db.add(
        QcInspection(
            inspection_number=f"QC-{lot_prefix}-{now.strftime('%Y%m%d%H%M%S')}",
            inspection_type=InspectionType.FINAL if output_lot_type == LotType.FG else InspectionType.IN_PROCESS,
            lot_id=output_lot.id,
            work_order_id=wo.id,
            spec_id=wo.spec_id,
            status=QcStatus.QC_HOLD,
            created_by=current_user.id,
        )
    )

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="work_orders",
        entity_id=str(wo.id),
        action="COMPLETE",
        new_value={
            "wo_number": wo.wo_number,
            "total_input_kg": str(total_input_kg),
            "good_output_qty": str(payload.good_output_qty),
            "moisture_loss_kg": str(payload.moisture_loss_kg),
            "process_loss_kg": str(payload.process_loss_kg),
            "actual_yield_pct": str(actual_yield_pct),
            "output_lot_number": output_lot.lot_number,
        },
    )

    result = MassBalanceOut(
        work_order_id=wo.id,
        wo_number=wo.wo_number,
        total_input_kg=total_input_kg,
        good_output_kg=payload.good_output_qty,
        waste_kg=payload.waste_qty,
        byproduct_kg=payload.byproduct_qty,
        moisture_loss_kg=payload.moisture_loss_kg,
        process_loss_kg=payload.process_loss_kg,
        actual_yield_pct=actual_yield_pct,
        output_lot_id=output_lot.id,
        output_lot_number=output_lot.lot_number,
        output_lot_type=output_lot_type,
        output_qc_status=output_lot.qc_status,
    )
    save_idempotent_response(
        db,
        idempotency_key,
        endpoint,
        current_user.id,
        status.HTTP_200_OK,
        result.model_dump(mode="json"),
    )
    db.commit()
    return result
