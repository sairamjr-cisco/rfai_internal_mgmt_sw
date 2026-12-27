import enum


class QcStatus(str, enum.Enum):
    QC_HOLD = "QC_HOLD"
    RELEASED = "RELEASED"
    REJECTED = "REJECTED"
    REWORK = "REWORK"


class LotType(str, enum.Enum):
    RM = "RM"
    ADDITIVE = "ADDITIVE"
    PACKAGING = "PACKAGING"
    CONSUMABLE = "CONSUMABLE"
    SPARE = "SPARE"
    WIP = "WIP"
    FG = "FG"
    BYPRODUCT = "BYPRODUCT"
    REWORK = "REWORK"


class DocStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    APPROVED = "APPROVED"
    OBSOLETE = "OBSOLETE"


class ValidationStatus(str, enum.Enum):
    APPROVED = "APPROVED"
    TO_BE_VALIDATED = "TO_BE_VALIDATED"


class BatchStatus(str, enum.Enum):
    PLANNED = "PLANNED"
    IN_PROGRESS = "IN_PROGRESS"
    PAUSED = "PAUSED"
    PENDING_QC = "PENDING_QC"
    COMPLETED = "COMPLETED"
    CLOSED = "CLOSED"


class InspectionType(str, enum.Enum):
    INCOMING = "INCOMING"
    IN_PROCESS = "IN_PROCESS"
    FINAL = "FINAL"
    SANITATION = "SANITATION"
