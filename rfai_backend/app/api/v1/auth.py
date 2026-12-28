import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    get_user_roles_and_permissions,
    hash_password,
    verify_password,
)
from app.models.security import User

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class LoginRequest(BaseModel):
    identifier: str | None = None
    username: str | None = None
    email: str | None = None
    password: str


class UserProfile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    username: str
    email: str
    full_name: str
    is_active: bool
    roles: list[str]
    permissions: list[str]


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    login_id = payload.identifier or payload.email or payload.username
    if not login_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide username, email, or identifier",
        )

    user = db.execute(
        select(User).where(or_(User.email == login_id, User.username == login_id))
    ).scalar_one_or_none()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive",
        )

    roles, permissions = get_user_roles_and_permissions(db, user.id)
    token = create_access_token(
        subject=str(user.id),
        extra_claims={"username": user.username, "roles": roles},
    )

    return TokenResponse(
        access_token=token,
        user=UserProfile(
            id=user.id,
            username=user.username,
            email=user.email,
            full_name=user.full_name,
            is_active=user.is_active,
            roles=roles,
            permissions=permissions,
        ),
    )


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


@router.get("/me", response_model=UserProfile)
def read_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    roles, permissions = get_user_roles_and_permissions(db, current_user.id)
    return UserProfile(
        id=current_user.id,
        username=current_user.username,
        email=current_user.email,
        full_name=current_user.full_name,
        is_active=current_user.is_active,
        roles=roles,
        permissions=permissions,
    )


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )

    current_user.password_hash = hash_password(payload.new_password)
    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="users",
        entity_id=str(current_user.id),
        action="CHANGE_PASSWORD",
        new_value={"username": current_user.username},
    )
    db.commit()
    return {"message": "Password updated successfully"}
