from typing import Any
import uuid

from fastapi import HTTPException, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.security import SyncIdempotencyKey


def get_cached_idempotent_response(
    db: Session,
    client_key: str | None,
    endpoint: str,
) -> JSONResponse | None:
    if not client_key:
        return None

    existing = db.execute(
        select(SyncIdempotencyKey).where(SyncIdempotencyKey.client_key == client_key)
    ).scalar_one_or_none()

    if not existing:
        return None

    if existing.endpoint != endpoint:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Idempotency-Key already used on a different endpoint",
        )

    return JSONResponse(
        status_code=existing.response_status,
        content=existing.response_body,
    )


def save_idempotent_response(
    db: Session,
    client_key: str | None,
    endpoint: str,
    user_id: uuid.UUID | None,
    response_status: int,
    response_body: Any,
) -> None:
    if not client_key:
        return

    record = SyncIdempotencyKey(
        client_key=client_key,
        endpoint=endpoint,
        user_id=user_id,
        response_status=response_status,
        response_body=jsonable_encoder(response_body),
    )
    db.add(record)
    db.flush()
