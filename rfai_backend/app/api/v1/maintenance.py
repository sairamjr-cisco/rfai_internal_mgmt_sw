from datetime import date, datetime, timedelta, timezone
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import get_current_user, get_user_roles_and_permissions
from app.models.maintenance import CalibrationRecord, EquipmentAsset, MaintenanceLog
from app.models.security import User
from app.schemas.maintenance import (
    CalibrationCreate,
    CalibrationOut,
    EquipmentCreate,
    EquipmentOut,
    MaintenanceLogCreate,
    MaintenanceLogOut,
    MaintenanceLogStatusUpdate,
)

router = APIRouter(prefix="/api/v1/maintenance", tags=["maintenance"])


def _require_maintenance_or_masters(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    _, perms = get_user_roles_and_permissions(db, current_user.id)
    if "maintenance:manage" not in perms and "masters:write" not in perms:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires maintenance:manage or masters:write permission",
        )
    return current_user


@router.get("/equipment", response_model=list[EquipmentOut])
def list_equipment(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(
            select(EquipmentAsset)
            .where(EquipmentAsset.is_active.is_(True))
            .order_by(EquipmentAsset.equipment_code)
        )
        .scalars()
        .all()
    )


@router.post("/equipment", response_model=EquipmentOut, status_code=status.HTTP_201_CREATED)
def create_equipment(
    payload: EquipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_maintenance_or_masters),
):
    code = payload.equipment_code.strip().upper()
    if db.execute(select(EquipmentAsset).where(EquipmentAsset.equipment_code == code)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Equipment code already exists")

    asset = EquipmentAsset(
        equipment_code=code,
        name=payload.name.strip(),
        line_code=payload.line_code,
        asset_type=payload.asset_type.strip(),
        status=payload.status,
        last_pm_date=payload.last_pm_date,
        next_pm_date=payload.next_pm_date,
        created_by=current_user.id,
    )
    db.add(asset)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="equipment_assets",
        entity_id=str(asset.id),
        action="CREATE",
        new_value={"equipment_code": asset.equipment_code, "status": asset.status},
    )
    db.commit()
    db.refresh(asset)
    return asset


@router.get("/logs", response_model=list[MaintenanceLogOut])
def list_maintenance_logs(
    equipment_id: uuid.UUID | None = None,
    status_filter: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(MaintenanceLog)
    if equipment_id:
        stmt = stmt.where(MaintenanceLog.equipment_id == equipment_id)
    if status_filter:
        stmt = stmt.where(MaintenanceLog.status == status_filter)
    return db.execute(stmt.order_by(MaintenanceLog.created_at.desc())).scalars().all()


@router.post("/logs", response_model=MaintenanceLogOut, status_code=status.HTTP_201_CREATED)
def create_maintenance_log(
    payload: MaintenanceLogCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_maintenance_or_masters),
):
    asset = db.get(EquipmentAsset, payload.equipment_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipment not found")

    log = MaintenanceLog(
        equipment_id=asset.id,
        maintenance_type=payload.maintenance_type,
        description=payload.description,
        downtime_minutes=payload.downtime_minutes,
        cost=payload.cost,
        performed_by=payload.performed_by,
        status=payload.status,
        created_by=current_user.id,
    )
    db.add(log)

    if payload.status == "COMPLETED" and payload.maintenance_type == "PREVENTIVE":
        asset.last_pm_date = datetime.now(timezone.utc).date()
    elif payload.status in ("OPEN", "IN_PROGRESS") and payload.maintenance_type == "BREAKDOWN":
        asset.status = "MAINTENANCE"

    db.flush()
    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="maintenance_logs",
        entity_id=str(log.id),
        action="CREATE",
        new_value={
            "equipment_code": asset.equipment_code,
            "maintenance_type": log.maintenance_type,
            "status": log.status,
        },
    )
    db.commit()
    db.refresh(log)
    return log


@router.patch("/logs/{log_id}", response_model=MaintenanceLogOut)
def update_maintenance_log_status(
    log_id: uuid.UUID,
    payload: MaintenanceLogStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_maintenance_or_masters),
):
    log = db.get(MaintenanceLog, log_id)
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Maintenance log not found")

    old_status = log.status
    log.status = payload.status
    if payload.downtime_minutes is not None:
        log.downtime_minutes = payload.downtime_minutes
    if payload.cost is not None:
        log.cost = payload.cost
    if payload.performed_by is not None:
        log.performed_by = payload.performed_by

    asset = db.get(EquipmentAsset, log.equipment_id)
    if asset and payload.status == "COMPLETED":
        asset.status = "OPERATIONAL"
        if log.maintenance_type == "PREVENTIVE":
            asset.last_pm_date = datetime.now(timezone.utc).date()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="maintenance_logs",
        entity_id=str(log.id),
        action="UPDATE",
        old_value={"status": old_status},
        new_value={"status": log.status},
    )
    db.commit()
    db.refresh(log)
    return log


@router.get("/calibrations", response_model=list[CalibrationOut])
def list_calibrations(
    equipment_id: uuid.UUID | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(CalibrationRecord)
    if equipment_id:
        stmt = stmt.where(CalibrationRecord.equipment_id == equipment_id)
    return db.execute(stmt.order_by(CalibrationRecord.calibrated_at.desc())).scalars().all()


@router.post("/calibrations", response_model=CalibrationOut, status_code=status.HTTP_201_CREATED)
def create_calibration(
    payload: CalibrationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_maintenance_or_masters),
):
    asset = db.get(EquipmentAsset, payload.equipment_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Equipment not found")

    rec = CalibrationRecord(
        equipment_id=asset.id,
        parameter_name=payload.parameter_name,
        reference_standard=payload.reference_standard,
        measured_value=payload.measured_value,
        tolerance=payload.tolerance,
        result=payload.result,
        next_due_date=payload.next_due_date,
        certificate_ref=payload.certificate_ref,
        created_by=current_user.id,
    )
    db.add(rec)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="calibration_records",
        entity_id=str(rec.id),
        action="CREATE",
        new_value={
            "equipment_code": asset.equipment_code,
            "parameter_name": rec.parameter_name,
            "result": rec.result,
        },
    )
    db.commit()
    db.refresh(rec)
    return rec


@router.get("/due")
def get_due_pm_and_calibrations(
    within_days: int = Query(default=14, ge=0, le=365),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    cutoff = date.today() + timedelta(days=within_days)

    due_pm = (
        db.execute(
            select(EquipmentAsset)
            .where(
                EquipmentAsset.is_active.is_(True),
                EquipmentAsset.next_pm_date.is_not(None),
                EquipmentAsset.next_pm_date <= cutoff,
            )
            .order_by(EquipmentAsset.next_pm_date.asc())
        )
        .scalars()
        .all()
    )

    due_cal = (
        db.execute(
            select(CalibrationRecord)
            .where(
                CalibrationRecord.next_due_date.is_not(None),
                CalibrationRecord.next_due_date <= cutoff,
            )
            .order_by(CalibrationRecord.next_due_date.asc())
        )
        .scalars()
        .all()
    )

    return {
        "cutoff_date": cutoff.isoformat(),
        "due_pm_equipment": [EquipmentOut.model_validate(e) for e in due_pm],
        "due_calibrations": [CalibrationOut.model_validate(c) for c in due_cal],
    }
