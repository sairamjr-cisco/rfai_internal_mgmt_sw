from datetime import datetime, timezone
from decimal import Decimal
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.security import get_current_user, require_permission
from app.models.enums import LotType, QcStatus
from app.models.inventory import (
    GrnHeader,
    GrnLine,
    Lot,
    PoLine,
    PurchaseOrder,
    StockAdjustment,
    StockLedger,
)
from app.models.masters import Item, StorageLocation
from app.models.security import User
from app.schemas.inventory import (
    GrnCreate,
    GrnOut,
    LotOut,
    MaterialIssueRequest,
    MaterialReturnRequest,
    PurchaseOrderCreate,
    PurchaseOrderOut,
    StockAdjustmentApprove,
    StockAdjustmentOut,
    StockAdjustmentRequest,
    StockLedgerOut,
)
from app.services.idempotency import get_cached_idempotent_response, save_idempotent_response

router = APIRouter(prefix="/api/v1", tags=["inventory"])


def _compute_lot_balance(db: Session, lot_id: uuid.UUID, location_id: uuid.UUID | None = None) -> Decimal:
    stmt = select(func.coalesce(func.sum(StockLedger.qty_delta), 0)).where(StockLedger.lot_id == lot_id)
    if location_id is not None:
        stmt = stmt.where(StockLedger.location_id == location_id)
    return Decimal(str(db.execute(stmt).scalar_one()))


def _generate_sequential_lot_number(db: Session, item_code: str) -> str:
    ym = datetime.now(timezone.utc).strftime("%Y%m")
    prefix = f"GRN-{ym}-{item_code.upper()}-"
    existing_count = db.execute(
        select(func.count(Lot.id)).where(Lot.lot_number.like(f"{prefix}%"))
    ).scalar_one()
    seq = int(existing_count) + 1
    candidate = f"{prefix}{seq:03d}"
    while db.execute(select(Lot.id).where(Lot.lot_number == candidate)).scalar_one_or_none():
        seq += 1
        candidate = f"{prefix}{seq:03d}"
    return candidate


@router.post("/po", response_model=PurchaseOrderOut, status_code=status.HTTP_201_CREATED)
def create_purchase_order(
    payload: PurchaseOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("purchase:manage")),
):
    po_num = payload.po_number or f"PO-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    if db.execute(select(PurchaseOrder).where(PurchaseOrder.po_number == po_num)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="PO number already exists")

    po = PurchaseOrder(
        po_number=po_num,
        supplier_id=payload.supplier_id,
        order_date=payload.order_date,
        expected_date=payload.expected_date,
        created_by=current_user.id,
    )
    db.add(po)
    db.flush()

    for line in payload.lines:
        db.add(
            PoLine(
                po_id=po.id,
                item_id=line.item_id,
                ordered_qty=line.ordered_qty,
                uom=line.uom,
                unit_price=line.unit_price,
            )
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="purchase_orders",
        entity_id=str(po.id),
        action="CREATE",
        new_value={"po_number": po.po_number, "line_count": len(payload.lines)},
    )
    db.commit()
    db.refresh(po)
    return db.execute(
        select(PurchaseOrder).options(selectinload(PurchaseOrder.lines)).where(PurchaseOrder.id == po.id)
    ).scalar_one()


@router.get("/po", response_model=list[PurchaseOrderOut])
def list_purchase_orders(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return (
        db.execute(
            select(PurchaseOrder)
            .options(selectinload(PurchaseOrder.lines))
            .order_by(PurchaseOrder.created_at.desc())
        )
        .scalars()
        .all()
    )


@router.post("/grn", response_model=GrnOut, status_code=status.HTTP_201_CREATED)
def create_grn(
    payload: GrnCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("grn:create")),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
):
    endpoint = "POST /api/v1/grn"
    cached = get_cached_idempotent_response(db, idempotency_key, endpoint)
    if cached is not None:
        return cached

    quarantine_loc = db.execute(
        select(StorageLocation).where(StorageLocation.location_code == "QUARANTINE")
    ).scalar_one_or_none()
    if not quarantine_loc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="QUARANTINE storage location not configured",
        )

    grn_num = payload.grn_number or f"GRN-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    if db.execute(select(GrnHeader).where(GrnHeader.grn_number == grn_num)).scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="GRN number already exists")

    grn = GrnHeader(
        grn_number=grn_num,
        po_id=payload.po_id,
        supplier_id=payload.supplier_id,
        store_id=payload.store_id,
        vehicle_number=payload.vehicle_number,
        invoice_number=payload.invoice_number,
        created_by=current_user.id,
    )
    db.add(grn)
    db.flush()

    created_lots: list[str] = []
    for line in payload.lines:
        item = db.get(Item, line.item_id)
        if not item:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Item {line.item_id} not found")

        lot_number = _generate_sequential_lot_number(db, item.item_code)
        lot = Lot(
            lot_number=lot_number,
            barcode_value=None,
            item_id=item.id,
            lot_type=line.lot_type,
            qc_status=QcStatus.QC_HOLD,
            source_grn_id=grn.id,
            mfg_date=line.mfg_date,
            expiry_date=line.expiry_date,
            unit_cost=line.unit_cost,
            created_by=current_user.id,
        )
        db.add(lot)
        db.flush()
        created_lots.append(lot.lot_number)

        db.add(
            GrnLine(
                grn_id=grn.id,
                po_line_id=line.po_line_id,
                item_id=item.id,
                lot_id=lot.id,
                received_qty=line.received_qty,
                uom=line.uom,
                unit_cost=line.unit_cost,
            )
        )

        if line.po_line_id:
            po_line = db.get(PoLine, line.po_line_id)
            if po_line:
                po_line.received_qty = po_line.received_qty + line.received_qty

        db.add(
            StockLedger(
                lot_id=lot.id,
                location_id=quarantine_loc.id,
                txn_type="GRN_RECEIPT",
                qty_delta=line.received_qty,
                ref_doc_type="GRN",
                ref_doc_id=grn.id,
                created_by=current_user.id,
            )
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="grn_headers",
        entity_id=str(grn.id),
        action="CREATE",
        new_value={"grn_number": grn.grn_number, "lots": created_lots, "qc_status": "QC_HOLD"},
    )

    db.flush()
    full_grn = db.execute(
        select(GrnHeader).options(selectinload(GrnHeader.lines)).where(GrnHeader.id == grn.id)
    ).scalar_one()
    response_data = GrnOut.model_validate(full_grn).model_dump(mode="json")
    save_idempotent_response(
        db,
        client_key=idempotency_key,
        endpoint=endpoint,
        user_id=current_user.id,
        response_status=status.HTTP_201_CREATED,
        response_body=response_data,
    )
    db.commit()
    return full_grn


@router.get("/lots", response_model=list[LotOut])
def list_lots(
    item_id: uuid.UUID | None = None,
    qc_status: QcStatus | None = None,
    lot_type: LotType | None = None,
    lot_number: str | None = None,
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

    stmt = select(Lot, func.coalesce(bal_subq.c.bal, 0).label("bal")).outerjoin(
        bal_subq, Lot.id == bal_subq.c.lot_id
    )
    if item_id:
        stmt = stmt.where(Lot.item_id == item_id)
    if qc_status:
        stmt = stmt.where(Lot.qc_status == qc_status)
    if lot_type:
        stmt = stmt.where(Lot.lot_type == lot_type)
    if lot_number:
        stmt = stmt.where(Lot.lot_number.ilike(f"%{lot_number}%"))

    rows = db.execute(stmt.order_by(Lot.created_at.desc())).all()
    result: list[LotOut] = []
    for lot, bal in rows:
        out = LotOut.model_validate(lot)
        out.available_qty_kg = Decimal(str(bal))
        result.append(out)
    return result


@router.get("/lots/fefo", response_model=list[LotOut])
def list_lots_fefo(
    item_id: uuid.UUID | None = None,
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

    stmt = (
        select(Lot, bal_subq.c.bal)
        .join(bal_subq, Lot.id == bal_subq.c.lot_id)
        .where(Lot.qc_status == QcStatus.RELEASED, bal_subq.c.bal > 0)
        .order_by(Lot.expiry_date.asc().nulls_last(), Lot.created_at.asc())
    )
    if item_id:
        stmt = stmt.where(Lot.item_id == item_id)

    rows = db.execute(stmt).all()
    result: list[LotOut] = []
    for lot, bal in rows:
        out = LotOut.model_validate(lot)
        out.available_qty_kg = Decimal(str(bal))
        result.append(out)
    return result


@router.post("/stock/issue", response_model=StockLedgerOut, status_code=status.HTTP_201_CREATED)
def issue_stock(
    payload: MaterialIssueRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("production:execute")),
):
    lot = db.execute(select(Lot).where(Lot.id == payload.lot_id).with_for_update()).scalar_one_or_none()
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lot not found")

    if lot.qc_status in (QcStatus.QC_HOLD, QcStatus.REJECTED, QcStatus.REWORK):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot issue lot {lot.lot_number}: QC status is {lot.qc_status.value}",
        )

    available_at_loc = _compute_lot_balance(db, lot.id, payload.from_location_id)
    if available_at_loc < payload.qty:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient stock at location: available {available_at_loc}, requested {payload.qty}",
        )

    ledger_out = StockLedger(
        lot_id=lot.id,
        location_id=payload.from_location_id,
        txn_type="PRODUCTION_ISSUE",
        qty_delta=-payload.qty,
        ref_doc_type=payload.ref_doc_type,
        ref_doc_id=payload.ref_doc_id,
        created_by=current_user.id,
    )
    db.add(ledger_out)

    if payload.to_location_id:
        db.add(
            StockLedger(
                lot_id=lot.id,
                location_id=payload.to_location_id,
                txn_type="WIP_RECEIPT",
                qty_delta=payload.qty,
                ref_doc_type=payload.ref_doc_type,
                ref_doc_id=payload.ref_doc_id,
                created_by=current_user.id,
            )
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="stock_ledger",
        entity_id=str(lot.id),
        action="ISSUE",
        new_value={"lot_number": lot.lot_number, "qty": str(payload.qty), "ref_doc_id": str(payload.ref_doc_id)},
    )
    db.commit()
    db.refresh(ledger_out)
    return ledger_out


@router.post("/stock/return", response_model=StockLedgerOut, status_code=status.HTTP_201_CREATED)
def return_stock(
    payload: MaterialReturnRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("production:execute")),
):
    lot = db.get(Lot, payload.lot_id)
    if not lot:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lot not found")

    ledger_in = StockLedger(
        lot_id=lot.id,
        location_id=payload.to_location_id,
        txn_type="PRODUCTION_RETURN",
        qty_delta=payload.qty,
        ref_doc_type=payload.ref_doc_type,
        ref_doc_id=payload.ref_doc_id,
        created_by=current_user.id,
    )
    db.add(ledger_in)
    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="stock_ledger",
        entity_id=str(lot.id),
        action="RETURN",
        new_value={"lot_number": lot.lot_number, "qty": str(payload.qty)},
    )
    db.commit()
    db.refresh(ledger_in)
    return ledger_in


@router.post("/stock/adjustments", response_model=StockAdjustmentOut, status_code=status.HTTP_201_CREATED)
def request_stock_adjustment(
    payload: StockAdjustmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("stock:adjust_request")),
):
    adj = StockAdjustment(
        adjustment_number=f"ADJ-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}",
        lot_id=payload.lot_id,
        location_id=payload.location_id,
        qty_delta=payload.qty_delta,
        reason=payload.reason,
        status="PENDING",
        requested_by=current_user.id,
    )
    db.add(adj)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="stock_adjustments",
        entity_id=str(adj.id),
        action="REQUEST",
        new_value={"qty_delta": str(adj.qty_delta), "reason": adj.reason},
        reason=adj.reason,
    )
    db.commit()
    db.refresh(adj)
    return adj


@router.post("/stock/adjustments/{adjustment_id}/approve", response_model=StockAdjustmentOut)
def approve_stock_adjustment(
    adjustment_id: uuid.UUID,
    payload: StockAdjustmentApprove,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("stock:adjust_approve")),
):
    adj = db.execute(
        select(StockAdjustment).where(StockAdjustment.id == adjustment_id).with_for_update()
    ).scalar_one_or_none()
    if not adj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Adjustment not found")
    if adj.status != "PENDING":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Adjustment already {adj.status}")

    if payload.approve:
        if adj.qty_delta < 0:
            current_bal = _compute_lot_balance(db, adj.lot_id, adj.location_id)
            if current_bal + adj.qty_delta < 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Adjustment would result in negative stock (current: {current_bal})",
                )
        adj.status = "APPROVED"
        adj.approved_by = current_user.id
        adj.approved_at = datetime.now(timezone.utc)
        db.add(
            StockLedger(
                lot_id=adj.lot_id,
                location_id=adj.location_id,
                txn_type="STOCK_ADJUSTMENT",
                qty_delta=adj.qty_delta,
                ref_doc_type="STOCK_ADJUSTMENT",
                ref_doc_id=adj.id,
                created_by=current_user.id,
            )
        )
    else:
        adj.status = "REJECTED"
        adj.approved_by = current_user.id
        adj.approved_at = datetime.now(timezone.utc)

    log_audit_event(
        db,
        user_id=current_user.id,
        entity_name="stock_adjustments",
        entity_id=str(adj.id),
        action="APPROVE" if payload.approve else "REJECT",
        old_value={"status": "PENDING"},
        new_value={"status": adj.status, "qty_delta": str(adj.qty_delta)},
        reason=payload.remarks or adj.reason,
    )
    db.commit()
    db.refresh(adj)
    return adj


@router.get("/stock/ledger", response_model=list[StockLedgerOut])
def list_stock_ledger(
    lot_id: uuid.UUID | None = None,
    location_id: uuid.UUID | None = None,
    txn_type: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(StockLedger)
    if lot_id:
        stmt = stmt.where(StockLedger.lot_id == lot_id)
    if location_id:
        stmt = stmt.where(StockLedger.location_id == location_id)
    if txn_type:
        stmt = stmt.where(StockLedger.txn_type == txn_type)
    return db.execute(stmt.order_by(StockLedger.created_at.desc()).limit(200)).scalars().all()
