export type QcStatus = 'QC_HOLD' | 'RELEASED' | 'REJECTED' | 'REWORK';
export type LotType = 'RM' | 'WIP' | 'FG' | 'PACKAGING' | 'REWORK';

export interface Lot {
  id: string;
  lot_number: string;
  item_id: string;
  item_name: string;
  lot_type: LotType;
  qc_status: QcStatus;
  available_qty_kg: number;
  unit_cost: number;
  expiry_date?: string;
}
