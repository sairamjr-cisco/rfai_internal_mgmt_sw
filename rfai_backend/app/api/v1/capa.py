from datetime import datetime, timezone
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import get_current_user, get_user_roles_and_permissions
from app.models.capa import CapaAction, Deviation
from app.models.security import User
from app.schemas.capa import (
    CapaActionCreate,
    CapaActionOut,
    CapaActionUpdate,
    DeviationCreate,
    DeviationOut,
    DeviationUpdate,
)

router = APIRouter(prefix="/api/v1/capa", tags=["capa"])


def _require_capa_write(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    _, perms = get_user_roles_and_permissions(db, current_user.id)
    if not any(p in perms for p in ("qc:release", "production:execute", "masters:write")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires qc:release, production:execute, or masters:write permission",
        )
    return current_user


@router.get("/deviations", response_model=list[DeviationOut])
def list_deviations(
    status_filter: str | None = None,
    severity: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Deviation)
    if status_filter:
        stmt = stmt.where(Deviation.status == status_filter)
    if severity:
        stmt = stmt.where(Deviation.severity == severity)
    return db.execute(stmt.order_by(Deviation.created_at.desc())).scalars().all()


@router.post("/deviations", response_model=DeviationOut, status_code=status.HTTP_201_CREATED)
def create_deviation(
    payload: DeviationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_capa_write),
):
    code = (
        payload.deviation_code.strip().upper()
        if payload.deviation_code
        else f"DEV-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    )
    if db.execute(select(Deviation).where(Deviation.deviation_code == code)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Deviation code already exists")

    dev = Deviation(
        deviation_code=code,
        source_type=payload.source_type,
        source_id=payload.source_id,
        severity=payload.severity,
        description=payload.description,
        root_cause=payload.root_cause,
        status="OPEN",
        raised_by=current_user.id,
        created_by=current_user.id,
    )
    db.add(dev)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="deviations",
        entity_id=str(dev.id),
        action="CREATE",
        new_value={
            "deviation_code": dev.deviation_code,
            "source_type": dev.source_type,
            "severity": dev.severity,
        },
    )
    db.commit()
    db.refresh(dev)
    return dev


@router.patch("/deviations/{deviation_id}", response_model=DeviationOut)
def update_deviation(
    deviation_id: uuid.UUID,
    payload: DeviationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_capa_write),
):
    dev = db.get(Deviation, deviation_id)
    if not dev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deviation not found")

    old_val = {"status": dev.status, "severity": dev.severity, "root_cause": dev.root_cause}
    if payload.root_cause is not None:
        dev.root_cause = payload.root_cause
    if payload.severity is not None:
        dev.severity = payload.severity
    if payload.status is not None:
        dev.status = payload.status
        if payload.status == "CLOSED":
            dev.closed_at = datetime.now(timezone.utc)

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="deviations",
        entity_id=str(dev.id),
        action="UPDATE",
        old_value=old_val,
        new_value={"status": dev.status, "severity": dev.severity, "root_cause": dev.root_cause},
    )
    db.commit()
    db.refresh(dev)
    return dev


@router.get("/actions", response_model=list[CapaActionOut])
def list_capa_actions(
    deviation_id: uuid.UUID | None = None,
    status_filter: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(CapaAction)
    if deviation_id:
        stmt = stmt.where(CapaAction.deviation_id == deviation_id)
    if status_filter:
        stmt = stmt.where(CapaAction.status == status_filter)
    return db.execute(stmt.order_by(CapaAction.created_at.desc())).scalars().all()


@router.post("/actions", response_model=CapaActionOut, status_code=status.HTTP_201_CREATED)
def create_capa_action(
    payload: CapaActionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_capa_write),
):
    dev = db.get(Deviation, payload.deviation_id)
    if not dev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deviation not found")

    action = CapaAction(
        deviation_id=dev.id,
        action_type=payload.action_type,
        description=payload.description,
        owner_id=payload.owner_id,
        due_date=payload.due_date,
        status="OPEN",
        created_by=current_user.id,
    )
    db.add(action)
    if dev.status == "OPEN":
        dev.status = "CAPA_PENDING"
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="capa_actions",
        entity_id=str(action.id),
        action="CREATE",
        new_value={
            "deviation_code": dev.deviation_code,
            "action_type": action.action_type,
            "status": action.status,
        },
    )
    db.commit()
    db.refresh(action)
    return action


@router.patch("/actions/{action_id}", response_model=CapaActionOut)
def update_capa_action(
    action_id: uuid.UUID,
    payload: CapaActionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_capa_write),
):
    action = db.get(CapaAction, action_id)
    if not action:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="CAPA action not found")

    old_val = {"status": action.status, "verification_notes": action.verification_notes}
    if payload.verification_notes is not None:
        action.verification_notes = payload.verification_notes
    if payload.owner_id is not None:
        action.owner_id = payload.owner_id
    if payload.due_date is not None:
        action.due_date = payload.due_date
    if payload.status is not None:
        action.status = payload.status
        if payload.status in ("VERIFIED", "CLOSED"):
            action.completed_at = datetime.now(timezone.utc)

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="capa_actions",
        entity_id=str(action.id),
        action="UPDATE",
        old_value=old_val,
        new_value={"status": action.status, "verification_notes": action.verification_notes},
    )
    db.commit()
    db.refresh(action)
    return action
