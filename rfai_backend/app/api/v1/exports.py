import csv
from datetime import date, datetime, time, timezone
import io

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user, get_user_roles_and_permissions
from app.models.enums import LotType, QcStatus
from app.models.inventory import GrnHeader, GrnLine, Lot, StockLedger
from app.models.masters import Item, Partner
from app.models.security import User

router = APIRouter(prefix="/api/v1/exports/vyapar", tags=["exports"])


def _require_export_access(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    _, perms = get_user_roles_and_permissions(db, current_user.id)
    if "masters:write" not in perms and "accounts:read" not in perms:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires masters:write or accounts:read permission",
        )
    return current_user


def _csv_response(filename: str, headers: list[str], rows: list[list]) -> StreamingResponse:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    writer.writerows(rows)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue().encode("utf-8-sig")]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/purchases")
def export_vyapar_purchases(
    from_date: date | None = None,
    to_date: date | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(_require_export_access),
):
    stmt = (
        select(GrnHeader, GrnLine, Partner, Item, Lot)
        .join(GrnLine, GrnLine.grn_id == GrnHeader.id)
        .join(Partner, Partner.id == GrnHeader.supplier_id)
        .join(Item, Item.id == GrnLine.item_id)
        .outerjoin(Lot, Lot.id == GrnLine.lot_id)
        .order_by(GrnHeader.received_at.desc())
    )
    if from_date:
        stmt = stmt.where(GrnHeader.received_at >= datetime.combine(from_date, time.min, tzinfo=timezone.utc))
    if to_date:
        stmt = stmt.where(GrnHeader.received_at <= datetime.combine(to_date, time.max, tzinfo=timezone.utc))

    records = db.execute(stmt).all()
    rows = []
    for grn, line, supplier, item, lot in records:
        rows.append([
            grn.received_at.date().isoformat(),
            grn.grn_number,
            grn.invoice_number or "",
            supplier.name,
            supplier.gstin or "",
            item.item_code,
            item.name,
            lot.lot_number if lot else "",
            str(line.received_qty),
            line.uom,
            str(line.unit_cost),
            str((line.received_qty * line.unit_cost).quantize(line.unit_cost)),
        ])

    return _csv_response(
        "vyapar_purchases.csv",
        [
            "Date",
            "GRN Number",
            "Invoice No",
            "Party Name",
            "Party GSTIN",
            "Item Code",
            "Item Name",
            "Batch/Lot No",
            "Quantity",
            "UOM",
            "Rate",
            "Amount",
        ],
        rows,
    )


@router.get("/inventory")
def export_vyapar_inventory(
    from_date: date | None = None,
    to_date: date | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(_require_export_access),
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
        select(Lot, Item, bal_subq.c.bal)
        .join(Item, Item.id == Lot.item_id)
        .join(bal_subq, Lot.id == bal_subq.c.lot_id)
        .where(Lot.qc_status == QcStatus.RELEASED, bal_subq.c.bal > 0)
        .order_by(Item.item_code, Lot.lot_number)
    )
    if from_date:
        stmt = stmt.where(Lot.created_at >= datetime.combine(from_date, time.min, tzinfo=timezone.utc))
    if to_date:
        stmt = stmt.where(Lot.created_at <= datetime.combine(to_date, time.max, tzinfo=timezone.utc))

    records = db.execute(stmt).all()
    rows = [
        [
            item.item_code,
            item.name,
            lot.lot_type.value,
            lot.lot_number,
            str(bal),
            item.base_uom,
            str(lot.unit_cost),
            lot.expiry_date.isoformat() if lot.expiry_date else "",
        ]
        for lot, item, bal in records
    ]

    return _csv_response(
        "vyapar_inventory.csv",
        ["Item Code", "Item Name", "Category", "Batch/Lot No", "Stock Qty", "UOM", "Unit Cost", "Expiry Date"],
        rows,
    )


@router.get("/sales-ready")
def export_vyapar_sales_ready(
    from_date: date | None = None,
    to_date: date | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(_require_export_access),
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
        select(Lot, Item, bal_subq.c.bal)
        .join(Item, Item.id == Lot.item_id)
        .join(bal_subq, Lot.id == bal_subq.c.lot_id)
        .where(
            Lot.lot_type == LotType.FG,
            Lot.qc_status == QcStatus.RELEASED,
            bal_subq.c.bal > 0,
        )
        .order_by(Lot.created_at.desc())
    )
    if from_date:
        stmt = stmt.where(Lot.created_at >= datetime.combine(from_date, time.min, tzinfo=timezone.utc))
    if to_date:
        stmt = stmt.where(Lot.created_at <= datetime.combine(to_date, time.max, tzinfo=timezone.utc))

    records = db.execute(stmt).all()
    rows = [
        [
            lot.created_at.date().isoformat(),
            item.item_code,
            item.name,
            lot.lot_number,
            str(bal),
            item.base_uom,
            str(lot.unit_cost),
            lot.mfg_date.isoformat() if lot.mfg_date else "",
            lot.expiry_date.isoformat() if lot.expiry_date else "",
            "COA_READY",
        ]
        for lot, item, bal in records
    ]

    return _csv_response(
        "vyapar_sales_ready.csv",
        [
            "Release Date",
            "Item Code",
            "Item Name",
            "Batch/Lot No",
            "Available Qty",
            "UOM",
            "Unit Cost",
            "Mfg Date",
            "Expiry Date",
            "QC Status",
        ],
        rows,
    )
