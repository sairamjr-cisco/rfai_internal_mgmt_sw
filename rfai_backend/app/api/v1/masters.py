from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import get_current_user, require_permission
from app.models.masters import (
    BomHeader,
    Item,
    Machine,
    Partner,
    ProductSpec,
    SopHeader,
    StorageLocation,
    Store,
)
from app.models.security import User
from app.schemas.masters import (
    BomHeaderOut,
    ItemCreate,
    ItemOut,
    MachineOut,
    PartnerCreate,
    PartnerOut,
    ProductSpecOut,
    SopHeaderOut,
    StorageLocationOut,
    StoreOut,
)

router = APIRouter(prefix="/api/v1", tags=["masters"])


@router.get("/items", response_model=list[ItemOut])
def list_items(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return db.execute(select(Item).where(Item.is_active.is_(True)).order_by(Item.item_code)).scalars().all()


@router.post("/items", response_model=ItemOut, status_code=status.HTTP_201_CREATED)
def create_item(
    payload: ItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("masters:write")),
):
    existing = db.execute(select(Item).where(Item.item_code == payload.item_code)).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Item code already exists")

    item = Item(
        item_code=payload.item_code,
        name=payload.name,
        item_type=payload.item_type,
        base_uom=payload.base_uom,
        storage_conditions=payload.storage_conditions,
        shelf_life_days=payload.shelf_life_days,
        created_by=current_user.id,
    )
    db.add(item)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="items",
        entity_id=str(item.id),
        action="CREATE",
        new_value={"item_code": item.item_code, "name": item.name, "item_type": item.item_type},
    )
    db.commit()
    db.refresh(item)
    return item


@router.get("/partners", response_model=list[PartnerOut])
def list_partners(
    partner_type: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Partner).where(Partner.is_active.is_(True))
    if partner_type:
        stmt = stmt.where(Partner.partner_type == partner_type.upper())
    return db.execute(stmt.order_by(Partner.partner_code)).scalars().all()


@router.post("/partners", response_model=PartnerOut, status_code=status.HTTP_201_CREATED)
def create_partner(
    payload: PartnerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("masters:write")),
):
    existing = db.execute(
        select(Partner).where(Partner.partner_code == payload.partner_code)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Partner code already exists")

    partner = Partner(
        partner_code=payload.partner_code,
        name=payload.name,
        partner_type=payload.partner_type.upper(),
        gstin=payload.gstin,
        contact_email=payload.contact_email,
        contact_phone=payload.contact_phone,
        address=payload.address,
        created_by=current_user.id,
    )
    db.add(partner)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="partners",
        entity_id=str(partner.id),
        action="CREATE",
        new_value={"partner_code": partner.partner_code, "name": partner.name, "partner_type": partner.partner_type},
    )
    db.commit()
    db.refresh(partner)
    return partner


@router.get("/stores", response_model=list[StoreOut])
def list_stores(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return db.execute(select(Store).where(Store.is_active.is_(True)).order_by(Store.store_code)).scalars().all()


@router.get("/storage-locations", response_model=list[StorageLocationOut])
def list_storage_locations(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(
            select(StorageLocation)
            .where(StorageLocation.is_active.is_(True))
            .order_by(StorageLocation.location_code)
        )
        .scalars()
        .all()
    )


@router.get("/machines", response_model=list[MachineOut])
def list_machines(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(select(Machine).where(Machine.is_active.is_(True)).order_by(Machine.machine_code))
        .scalars()
        .all()
    )


@router.get("/boms", response_model=list[BomHeaderOut])
def list_boms(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(select(BomHeader).where(BomHeader.is_active.is_(True)).order_by(BomHeader.bom_code))
        .scalars()
        .all()
    )


@router.get("/sops", response_model=list[SopHeaderOut])
def list_sops(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(select(SopHeader).where(SopHeader.is_active.is_(True)).order_by(SopHeader.sop_number))
        .scalars()
        .all()
    )


@router.get("/specs", response_model=list[ProductSpecOut])
def list_specs(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(select(ProductSpec).where(ProductSpec.is_active.is_(True)).order_by(ProductSpec.spec_code))
        .scalars()
        .all()
    )
