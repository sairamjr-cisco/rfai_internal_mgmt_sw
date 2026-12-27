import uuid
from typing import Any
from sqlalchemy.orm import Session

from app.models.security import AuditLog


def log_audit_event(
    db: Session,
    user_id: uuid.UUID | None,
    entity_name: str,
    entity_id: str,
    action: str,
    old_value: Any = None,
    new_value: Any = None,
    reason: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        user_id=user_id,
        entity_name=entity_name,
        entity_id=str(entity_id),
        action=action,
        old_value=old_value,
        new_value=new_value,
        reason=reason,
    )
    db.add(entry)
    db.flush()
    return entry
