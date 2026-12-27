from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.masters import Machine, StorageLocation, Store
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
]

DEFAULT_LOCATIONS = [
    ("QUARANTINE", "Quarantine / Incoming Hold", "QUARANTINE"),
    ("RM_STORE", "Raw Material Ambient Store", "RM"),
    ("COLD_ROOM", "Cold Storage Room (4°C)", "COLD_STORAGE"),
    ("WIP_FLOOR", "Shop-Floor WIP Staging", "WIP"),
    ("FG_STORE", "Finished Goods Dispatch Store", "FG"),
    ("REJECTED", "Rejected & Scrap Cage", "REJECTED"),
    ("SPARES", "Engineering Spares & Consumables", "SPARES"),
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

    main_store = store_map["MAIN_STORE"]
    for loc_code, loc_name, loc_type in DEFAULT_LOCATIONS:
        loc = db.execute(
            select(StorageLocation).where(StorageLocation.location_code == loc_code)
        ).scalar_one_or_none()
        if not loc:
            db.add(
                StorageLocation(
                    store_id=main_store.id,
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

    db.commit()


if __name__ == "__main__":
    with SessionLocal() as session:
        seed_all(session)
    print("RFAI Milestone 1 seed completed successfully.")
