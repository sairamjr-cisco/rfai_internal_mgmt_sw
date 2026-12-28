from datetime import datetime
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import hash_password, require_permission
from app.models.security import Role, RolePermission, User, UserRole

router = APIRouter(prefix="/api/v1", tags=["users"])


class RoleOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    permissions: list[str]


class UserOut(BaseModel):
    id: uuid.UUID
    username: str
    email: str
    full_name: str
    role: str
    roles: list[str]
    is_active: bool
    created_at: datetime


class UserCreate(BaseModel):
    email: str
    full_name: str
    password: str = Field(min_length=8)
    username: str | None = None
    role_id: uuid.UUID | None = None
    role_name: str | None = None


class UserUpdate(BaseModel):
    is_active: bool | None = None
    full_name: str | None = None
    role_id: uuid.UUID | None = None
    role_name: str | None = None


def _to_user_out(user: User) -> UserOut:
    role_names = [ur.role.name for ur in user.user_roles if ur.role]
    return UserOut(
        id=user.id,
        username=user.username,
        email=user.email,
        full_name=user.full_name,
        role=role_names[0] if role_names else "Unassigned",
        roles=role_names,
        is_active=user.is_active,
        created_at=user.created_at,
    )


@router.get("/roles", response_model=list[RoleOut])
def list_roles(
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("masters:write")),
):
    roles = (
        db.execute(
            select(Role)
            .options(selectinload(Role.role_permissions).selectinload(RolePermission.permission))
            .where(Role.is_active.is_(True))
            .order_by(Role.name)
        )
        .scalars()
        .all()
    )
    return [
        RoleOut(
            id=r.id,
            name=r.name,
            description=r.description,
            permissions=sorted(rp.permission.code for rp in r.role_permissions if rp.permission),
        )
        for r in roles
    ]


@router.get("/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_permission("masters:write")),
):
    users = (
        db.execute(
            select(User)
            .options(selectinload(User.user_roles).selectinload(UserRole.role))
            .order_by(User.created_at.desc())
        )
        .scalars()
        .all()
    )
    return [_to_user_out(u) for u in users]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("masters:write")),
):
    email_clean = payload.email.strip().lower()
    username_clean = (payload.username or email_clean.split("@")[0]).strip().lower()

    existing = db.execute(
        select(User).where(or_(User.email == email_clean, User.username == username_clean))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email or username already exists",
        )

    role: Role | None = None
    if payload.role_id:
        role = db.get(Role, payload.role_id)
    elif payload.role_name:
        role = db.execute(select(Role).where(Role.name == payload.role_name)).scalar_one_or_none()
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Specified role not found")

    user = User(
        username=username_clean,
        email=email_clean,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        is_active=True,
        created_by=current_user.id,
    )
    db.add(user)
    db.flush()

    db.add(UserRole(user_id=user.id, role_id=role.id, created_by=current_user.id))
    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="users",
        entity_id=str(user.id),
        action="CREATE",
        new_value={"email": user.email, "username": user.username, "role": role.name},
    )
    db.commit()

    created = db.execute(
        select(User)
        .options(selectinload(User.user_roles).selectinload(UserRole.role))
        .where(User.id == user.id)
    ).scalar_one()
    return _to_user_out(created)


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("masters:write")),
):
    user = db.execute(
        select(User)
        .options(selectinload(User.user_roles).selectinload(UserRole.role))
        .where(User.id == user_id)
    ).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.id == current_user.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own account",
        )

    old_val = {
        "is_active": user.is_active,
        "full_name": user.full_name,
        "roles": [ur.role.name for ur in user.user_roles if ur.role],
    }

    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.full_name is not None and payload.full_name.strip():
        user.full_name = payload.full_name.strip()

    if payload.role_id is not None or payload.role_name is not None:
        role: Role | None = None
        if payload.role_id:
            role = db.get(Role, payload.role_id)
        elif payload.role_name:
            role = db.execute(select(Role).where(Role.name == payload.role_name)).scalar_one_or_none()
        if not role:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Specified role not found")

        db.execute(delete(UserRole).where(UserRole.user_id == user.id))
        db.add(UserRole(user_id=user.id, role_id=role.id, created_by=current_user.id))

    db.flush()
    updated = db.execute(
        select(User)
        .options(selectinload(User.user_roles).selectinload(UserRole.role))
        .where(User.id == user.id)
    ).scalar_one()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="users",
        entity_id=str(user.id),
        action="UPDATE",
        old_value=old_val,
        new_value={
            "is_active": updated.is_active,
            "full_name": updated.full_name,
            "roles": [ur.role.name for ur in updated.user_roles if ur.role],
        },
    )
    db.commit()
    return _to_user_out(updated)
