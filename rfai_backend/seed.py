from datetime import date, timedelta
from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.enums import BatchStatus, DocStatus, ValidationStatus
from app.models.maintenance import CalibrationRecord, EquipmentAsset, MaintenanceLog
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
from app.models.production import ManufacturingOrder, WorkOrder
from app.models.security import Permission, Role, RolePermission, User, UserRole

ROLES_PERMISSIONS: dict[str, list[str]] = {
    "Stores": [
        "masters:read",
        "grn:create",
        "stock:adjust_request",
    ],
    "QC": [
        "masters:read",
        "qc:release",
        "audit:read",
    ],
    "Production": [
        "masters:read",
        "production:execute",
    ],
    "Maintenance": [
        "masters:read",
        "maintenance:manage",
    ],
    "Purchase": [
        "masters:read",
        "purchase:manage",
    ],
    "Accounts": [
        "masters:read",
        "accounts:read",
        "control_tower:read",
    ],
    "HR": [
        "masters:read",
        "hr:manage",
    ],
    "Management": [
        "masters:read",
        "masters:write",
        "grn:create",
        "qc:release",
        "stock:adjust_request",
        "stock:adjust_approve",
        "production:execute",
        "maintenance:manage",
        "purchase:manage",
        "accounts:read",
        "hr:manage",
        "audit:read",
        "control_tower:read",
    ],
}

PERMISSION_DESCRIPTIONS: dict[str, str] = {
    "masters:read": "Read master data (items, BOM, SOP, specs, machines)",
    "masters:write": "Create and update master data",
    "grn:create": "Create Goods Receipt Notes and receive stock",
    "qc:release": "Perform QC inspections and release/hold/reject lots",
    "stock:adjust_request": "Request stock adjustments",
    "stock:adjust_approve": "Approve stock adjustments",
    "production:execute": "Execute work orders, consume lots, log parameters",
    "maintenance:manage": "Manage machine maintenance and breakdowns",
    "purchase:manage": "Create and manage purchase orders",
    "accounts:read": "View costing, valuation, and financial summaries",
    "hr:manage": "Manage operator training and HR records",
    "audit:read": "View immutable audit logs and traceability",
    "control_tower:read": "View management factory control tower",
}

DEFAULT_STORES = [
    ("MAIN_STORE", "RFAI Main Factory Store", "Primary factory warehouse"),
    ("RAW_MAT_STORE", "Raw Material Store", "Dedicated ambient raw material & packaging store"),
    ("COLD_FG_STORE", "Cold Storage / Finished Goods Store", "Temperature-controlled & FG dispatch warehouse"),
]

DEFAULT_LOCATIONS = [
    ("QUARANTINE", "Quarantine / Incoming Hold", "QUARANTINE", "MAIN_STORE"),
    ("RM_STORE", "Raw Material Ambient Store", "RM", "MAIN_STORE"),
    ("COLD_ROOM", "Cold Storage Room (4°C)", "COLD_STORAGE", "MAIN_STORE"),
    ("WIP_FLOOR", "Shop-Floor WIP Staging", "WIP", "MAIN_STORE"),
    ("FG_STORE", "Finished Goods Dispatch Store", "FG", "MAIN_STORE"),
    ("REJECTED", "Rejected & Scrap Cage", "REJECTED", "MAIN_STORE"),
    ("SPARES", "Engineering Spares & Consumables", "SPARES", "MAIN_STORE"),
    ("RM-RACK-A1", "RM Rack A1 – Fresh Produce & Pulps", "RM", "RAW_MAT_STORE"),
    ("RM-RACK-A2", "RM Rack A2 – Additives & Carriers", "RM", "RAW_MAT_STORE"),
    ("PKG-BAY-01", "Packaging Bay 01 – Pouches & Cartons", "PACKAGING", "RAW_MAT_STORE"),
    ("COLD-CHAMBER-1", "Cold Chamber 1 (4°C)", "COLD_STORAGE", "COLD_FG_STORE"),
    ("FG-ZONE-B1", "FG Dispatch Zone B1", "FG", "COLD_FG_STORE"),
    ("FG-ZONE-B2", "FG Export Pallet Zone B2", "FG", "COLD_FG_STORE"),
]

RFAI_SUPPLIERS = [
    (
        "SUP-RATNAGIRI",
        "Ratnagiri Agro Orchards Pvt Ltd",
        "SUPPLIER",
        "27AABCR1234A1Z5",
        "dispatch@ratnagiriagro.in",
        "+91-9822011223",
        "MIDC Ratnagiri, Maharashtra",
    ),
    (
        "SUP-MYSORE-FPO",
        "Mysore Horticulture FPO",
        "SUPPLIER",
        "29AABCM5678B1Z2",
        "orders@mysorefpo.org",
        "+91-9845022334",
        "Nanjangud Road, Mysuru, Karnataka",
    ),
    (
        "SUP-GUJ-STARCH",
        "Gujarat Nutri-Ingredients Ltd",
        "SUPPLIER",
        "24AABCG9012C1Z8",
        "sales@gujnutri.in",
        "+91-9825033445",
        "GIDC Ankleshwar, Gujarat",
    ),
    (
        "SUP-FLEXIPACK",
        "Deccan Food-Grade Packaging Co",
        "SUPPLIER",
        "27AABCD3456D1Z1",
        "qa@deccanpack.in",
        "+91-9823044556",
        "Chakan MIDC, Pune, Maharashtra",
    ),
]

RFAI_ITEMS = [
    ("RM-MNG-ALPH", "Fresh Alphonso Mango (Grade-A)", "RM", "kg", "Chilled 8-12°C, Max 5 Days", 7),
    ("RM-BAN-YEL", "Fresh Yelakki Banana (Ripened)", "RM", "kg", "Ambient 18-22°C, Ventilated", 5),
    ("ADD-MDX-DE10", "Maltodextrin DE-10 (Food Grade)", "ADDITIVE", "kg", "Cool & Dry (<25°C, <60% RH)", 730),
    ("PKG-POUCH-250", "Food-Grade Stand-Up Pouch (250g)", "PACKAGING", "pcs", "Clean Dry Packaging Store", 1095),
    ("FG-MNG-PWD", "Spray-Dried Mango Powder", "FG", "kg", "Cool & Dry (<25°C, Sealed)", 365),
    ("FG-BAN-FD", "Freeze-Dried Banana Slices", "FG", "kg", "Cool & Dry (<25°C, Nitrogen Flushed)", 540),
]

RFAI_MACHINES = [
    ("PULP-001", "Fruit Pulper & Destoner 1", "Pre-Processing", "IDLE", 500),
    ("HPD-001", "Heat Pump Dryer 1", "Dehydration", "IDLE", 150),
    ("FD-001", "Freeze Dryer 1", "Dehydration", "IDLE", 80),
    ("SD-001", "Spray Dryer Tower 1", "Powder Line", "IDLE", 200),
    ("PULV-001", "Hammer Mill Pulverizer 1", "Milling", "IDLE", 250),
    ("SIEV-001", "Vibro Sifter & Magnet 1", "Sieving", "IDLE", 300),
    ("BLD-001", "Ribbon Blender 1", "Blending", "IDLE", 400),
    ("KTL-001", "Steam Jacketed Kettle 1", "Thermal Processing", "IDLE", 350),
    ("PACK-001", "FFS Pouch & Jar Packing Line 1", "Packaging", "IDLE", 300),
]


def seed_all(db: Session) -> None:
    # 1. Permissions
    perm_map: dict[str, Permission] = {}
    for code, desc in PERMISSION_DESCRIPTIONS.items():
        perm = db.execute(select(Permission).where(Permission.code == code)).scalar_one_or_none()
        if not perm:
            perm = Permission(code=code, description=desc)
            db.add(perm)
            db.flush()
        perm_map[code] = perm

    # 2. Roles & RolePermissions
    role_map: dict[str, Role] = {}
    for role_name, perm_codes in ROLES_PERMISSIONS.items():
        role = db.execute(select(Role).where(Role.name == role_name)).scalar_one_or_none()
        if not role:
            role = Role(name=role_name, description=f"{role_name} role")
            db.add(role)
            db.flush()
        role_map[role_name] = role

        for code in perm_codes:
            perm = perm_map[code]
            exists = db.execute(
                select(RolePermission).where(
                    RolePermission.role_id == role.id,
                    RolePermission.permission_id == perm.id,
                )
            ).scalar_one_or_none()
            if not exists:
                db.add(RolePermission(role_id=role.id, permission_id=perm.id))

    # 3. Default Admin User
    admin = db.execute(select(User).where(User.email == "admin@rfai.local")).scalar_one_or_none()
    if not admin:
        admin = User(
            username="admin",
            email="admin@rfai.local",
            full_name="RFAI System Administrator",
            password_hash=hash_password("Admin@1234"),
            is_active=True,
        )
        db.add(admin)
        db.flush()

    mgmt_role = role_map["Management"]
    has_mgmt = db.execute(
        select(UserRole).where(UserRole.user_id == admin.id, UserRole.role_id == mgmt_role.id)
    ).scalar_one_or_none()
    if not has_mgmt:
        db.add(UserRole(user_id=admin.id, role_id=mgmt_role.id))

    # 4. Default Stores & Storage Locations
    store_map: dict[str, Store] = {}
    for code, name, desc in DEFAULT_STORES:
        store = db.execute(select(Store).where(Store.store_code == code)).scalar_one_or_none()
        if not store:
            store = Store(store_code=code, name=name, description=desc, created_by=admin.id)
            db.add(store)
            db.flush()
        store_map[code] = store

    for loc_code, loc_name, loc_type, parent_store_code in DEFAULT_LOCATIONS:
        loc = db.execute(
            select(StorageLocation).where(StorageLocation.location_code == loc_code)
        ).scalar_one_or_none()
        if not loc:
            db.add(
                StorageLocation(
                    store_id=store_map[parent_store_code].id,
                    location_code=loc_code,
                    name=loc_name,
                    location_type=loc_type,
                    created_by=admin.id,
                )
            )

    # 5. RFAI Machines
    for m_code, m_name, wc, m_status, cap in RFAI_MACHINES:
        machine = db.execute(
            select(Machine).where(Machine.machine_code == m_code)
        ).scalar_one_or_none()
        if not machine:
            db.add(
                Machine(
                    machine_code=m_code,
                    name=m_name,
                    work_centre=wc,
                    status=m_status,
                    capacity_kg_hr=cap,
                    created_by=admin.id,
                )
            )

    # 6. RFAI Suppliers (Partners)
    for p_code, p_name, p_type, gstin, email, phone, address in RFAI_SUPPLIERS:
        partner = db.execute(
            select(Partner).where(Partner.partner_code == p_code)
        ).scalar_one_or_none()
        if not partner:
            db.add(
                Partner(
                    partner_code=p_code,
                    name=p_name,
                    partner_type=p_type,
                    gstin=gstin,
                    contact_email=email,
                    contact_phone=phone,
                    address=address,
                    created_by=admin.id,
                )
            )

    # 7. RFAI Items
    item_map: dict[str, Item] = {}
    for i_code, i_name, i_type, uom, cond, shelf_life in RFAI_ITEMS:
        item = db.execute(
            select(Item).where(Item.item_code == i_code)
        ).scalar_one_or_none()
        if not item:
            item = Item(
                item_code=i_code,
                name=i_name,
                item_type=i_type,
                base_uom=uom,
                storage_conditions=cond,
                shelf_life_days=shelf_life,
                created_by=admin.id,
            )
            db.add(item)
            db.flush()
        item_map[i_code] = item

    # 8. Baseline Spec, BOM, SOP & Starter MO/WO for Tab 2
    fg_item = item_map.get("FG-MNG-PWD")
    sd_machine = db.execute(
        select(Machine).where(Machine.machine_code == "SD-001")
    ).scalar_one_or_none()

    if fg_item and sd_machine:
        spec = db.execute(
            select(ProductSpec).where(
                ProductSpec.spec_code == "SPEC-MNG-PWD-01",
                ProductSpec.version == 1,
            )
        ).scalar_one_or_none()
        if not spec:
            spec = ProductSpec(
                spec_code="SPEC-MNG-PWD-01",
                item_id=fg_item.id,
                version=1,
                status=DocStatus.APPROVED,
                validation_status=ValidationStatus.TO_BE_VALIDATED,
                parameters_json=[],
                created_by=admin.id,
            )
            db.add(spec)
            db.flush()

        bom = db.execute(
            select(BomHeader).where(
                BomHeader.bom_code == "BOM-MNG-PWD-01",
                BomHeader.version == 1,
            )
        ).scalar_one_or_none()
        if not bom:
            bom = BomHeader(
                bom_code="BOM-MNG-PWD-01",
                output_item_id=fg_item.id,
                version=1,
                status=DocStatus.APPROVED,
                expected_yield_pct=None,
                validation_status=ValidationStatus.TO_BE_VALIDATED,
                created_by=admin.id,
            )
            db.add(bom)
            db.flush()

        sop = db.execute(
            select(SopHeader).where(
                SopHeader.sop_number == "SOP-SD-MNG-01",
                SopHeader.version == 1,
            )
        ).scalar_one_or_none()
        if not sop:
            sop = SopHeader(
                sop_number="SOP-SD-MNG-01",
                title="Spray Drying of Alphonso Mango Pulp",
                item_id=fg_item.id,
                machine_id=sd_machine.id,
                version=1,
                status=DocStatus.APPROVED,
                created_by=admin.id,
            )
            db.add(sop)
            db.flush()

        mo = db.execute(
            select(ManufacturingOrder).where(
                ManufacturingOrder.mo_number == "MO-RFAI-2612-001"
            )
        ).scalar_one_or_none()
        if not mo:
            mo = ManufacturingOrder(
                mo_number="MO-RFAI-2612-001",
                item_id=fg_item.id,
                sales_order_ref="SO-2612-001",
                planned_qty=Decimal("100.000"),
                status=BatchStatus.PLANNED,
                created_by=admin.id,
            )
            db.add(mo)
            db.flush()

        wo = db.execute(
            select(WorkOrder).where(WorkOrder.wo_number == "WO-SD-001-001")
        ).scalar_one_or_none()
        if not wo:
            db.add(
                WorkOrder(
                    wo_number="WO-SD-001-001",
                    mo_id=mo.id,
                    machine_id=sd_machine.id,
                    item_id=fg_item.id,
                    bom_id=bom.id,
                    sop_id=sop.id,
                    spec_id=spec.id,
                    planned_qty=Decimal("100.000"),
                    status=BatchStatus.PLANNED,
                    created_by=admin.id,
                )
            )

    # 9. Phase 2 Equipment Assets, PM Log, and Calibration Record
    today = date.today()
    sd_asset = db.execute(
        select(EquipmentAsset).where(EquipmentAsset.equipment_code == "SD-001")
    ).scalar_one_or_none()
    if not sd_asset:
        sd_asset = EquipmentAsset(
            equipment_code="SD-001",
            name="Spray Dryer Tower 1",
            line_code="SD-001",
            asset_type="Dryer",
            status="OPERATIONAL",
            last_pm_date=today - timedelta(days=20),
            next_pm_date=today + timedelta(days=10),
            created_by=admin.id,
        )
        db.add(sd_asset)
        db.flush()

    hd_asset = db.execute(
        select(EquipmentAsset).where(EquipmentAsset.equipment_code == "HD-001")
    ).scalar_one_or_none()
    if not hd_asset:
        hd_asset = EquipmentAsset(
            equipment_code="HD-001",
            name="Heat Pump Dehydrator 1",
            line_code="HPD-001",
            asset_type="Dehydrator",
            status="OPERATIONAL",
            last_pm_date=today - timedelta(days=15),
            next_pm_date=today + timedelta(days=15),
            created_by=admin.id,
        )
        db.add(hd_asset)
        db.flush()

    has_pm = db.execute(
        select(MaintenanceLog).where(
            MaintenanceLog.equipment_id == sd_asset.id,
            MaintenanceLog.maintenance_type == "PREVENTIVE",
        )
    ).scalar_one_or_none()
    if not has_pm:
        db.add(
            MaintenanceLog(
                equipment_id=sd_asset.id,
                maintenance_type="PREVENTIVE",
                description="Quarterly atomizer nozzle & cyclone seal inspection",
                downtime_minutes=45,
                cost=Decimal("2500.00"),
                performed_by="M. Deshmukh",
                status="COMPLETED",
                created_by=admin.id,
            )
        )

    has_cal = db.execute(
        select(CalibrationRecord).where(
            CalibrationRecord.equipment_id == sd_asset.id,
            CalibrationRecord.parameter_name == "Inlet Air Temperature PT-100",
        )
    ).scalar_one_or_none()
    if not has_cal:
        db.add(
            CalibrationRecord(
                equipment_id=sd_asset.id,
                parameter_name="Inlet Air Temperature PT-100",
                reference_standard="NABL Master RTD Calibrator",
                measured_value="160.2 °C",
                tolerance="± 0.5 °C",
                result="PASS",
                next_due_date=today + timedelta(days=180),
                certificate_ref="CAL-RFAI-2026-001",
                created_by=admin.id,
            )
        )

    db.commit()


if __name__ == "__main__":
    with SessionLocal() as session:
        seed_all(session)
    print("RFAI Milestone 1 seed completed successfully.")
