from datetime import datetime, timezone
from decimal import Decimal
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import get_current_user, require_permission
from app.models.enums import InspectionType, QcStatus
from app.models.inventory import Lot, StockLedger
from app.models.masters import StorageLocation
from app.models.qc import QcInspection, QcInspectionResult
from app.models.security import User
from app.schemas.inventory import LotOut
from app.schemas.qc import QcDispositionRequest, QcInspectionOut

router = APIRouter(prefix="/api/v1", tags=["qc"])


@router.get("/inspections/pending")
def list_pending_inspections(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    bal_subq = (
        select(
            StockLedger.lot_id,
            func.coalesce(func.sum(StockLedger.qty_delta), 0).label("bal"),
        )
        .group_by(StockLedger.lot_id)
        .subquery()
    )

    hold_rows = db.execute(
        select(Lot, func.coalesce(bal_subq.c.bal, 0).label("bal"))
        .outerjoin(bal_subq, Lot.id == bal_subq.c.lot_id)
        .where(Lot.qc_status == QcStatus.QC_HOLD)
        .order_by(Lot.created_at.desc())
    ).all()

    hold_lots: list[LotOut] = []
    for lot, bal in hold_rows:
        out = LotOut.model_validate(lot)
        out.available_qty_kg = Decimal(str(bal))
        hold_lots.append(out)

    pending_inspections = (
        db.execute(
            select(QcInspection)
            .options(selectinload(QcInspection.results))
            .where(QcInspection.status == QcStatus.QC_HOLD)
            .order_by(QcInspection.created_at.desc())
        )
        .scalars()
        .all()
    )

    return {
        "hold_lots": hold_lots,
        "pending_inspections": [QcInspectionOut.model_validate(i) for i in pending_inspections],
    }


@router.post("/inspections/incoming", response_model=QcInspectionOut, status_code=status.HTTP_201_CREATED)
def record_incoming_inspection(
    payload: QcDispositionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("qc:release")),
):
    lot = db.execute(select(Lot).where(Lot.id == payload.lot_id).with_for_update()).scalar_one_or_none()
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lot not found")

    prev_status = lot.qc_status
    now = datetime.now(timezone.utc)

    inspection = QcInspection(
        inspection_number=f"QC-IN-{now.strftime('%Y%m%d%H%M%S')}-{str(uuid.uuid4())[:4].upper()}",
        inspection_type=InspectionType.INCOMING,
        lot_id=lot.id,
        spec_id=payload.spec_id,
        status=payload.disposition,
        inspector_id=current_user.id,
        inspected_at=now,
        remarks=payload.remarks,
        created_by=current_user.id,
    )
    db.add(inspection)
    db.flush()

    for res in payload.results:
        db.add(
            QcInspectionResult(
                inspection_id=inspection.id,
                parameter_name=res.parameter_name,
                measured_value=res.measured_value,
                expected_range=res.expected_range,
                passed=res.passed,
            )
        )

    lot.qc_status = payload.disposition

    # Transfer stock from QUARANTINE if RELEASED or REJECTED
    if payload.disposition in (QcStatus.RELEASED, QcStatus.REJECTED):
        quarantine_loc = db.execute(
            select(StorageLocation).where(StorageLocation.location_code == "QUARANTINE")
        ).scalar_one_or_none()
        if not quarantine_loc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="QUARANTINE storage location not configured",
            )

        target_code = (
            payload.target_location_code
            if payload.disposition == QcStatus.RELEASED
            else "REJECTED"
        )
        target_loc = db.execute(
            select(StorageLocation).where(StorageLocation.location_code == target_code)
        ).scalar_one_or_none()
        if not target_loc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target storage location '{target_code}' not found",
            )

        quarantine_qty = Decimal(
            str(
                db.execute(
                    select(func.coalesce(func.sum(StockLedger.qty_delta), 0)).where(
                        StockLedger.lot_id == lot.id,
                        StockLedger.location_id == quarantine_loc.id,
                    )
                ).scalar_one()
            )
        )

        if quarantine_qty > 0 and target_loc.id != quarantine_loc.id:
            db.add(
                StockLedger(
                    lot_id=lot.id,
                    location_id=quarantine_loc.id,
                    txn_type="QC_TRANSFER_OUT",
                    qty_delta=-quarantine_qty,
                    ref_doc_type="QC_INSPECTION",
                    ref_doc_id=inspection.id,
                    created_by=current_user.id,
                )
            )
            db.add(
                StockLedger(
                    lot_id=lot.id,
                    location_id=target_loc.id,
                    txn_type="QC_TRANSFER_IN",
                    qty_delta=quarantine_qty,
                    ref_doc_type="QC_INSPECTION",
                    ref_doc_id=inspection.id,
                    created_by=current_user.id,
                )
            )

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="lots",
        entity_id=str(lot.id),
        action="QC_DISPOSITION",
        old_value={"qc_status": prev_status.value},
        new_value={"qc_status": payload.disposition.value, "inspection_number": inspection.inspection_number},
        reason=payload.remarks,
    )

    db.commit()
    return db.execute(
        select(QcInspection)
        .options(selectinload(QcInspection.results))
        .where(QcInspection.id == inspection.id)
    ).scalar_one()
