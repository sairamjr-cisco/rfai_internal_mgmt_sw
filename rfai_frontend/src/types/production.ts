export type TbvString = 'TO BE VALIDATED';

export interface DynamicParameter {
  key: string;
  label: string;
  unit: string;
  min_limit: number | TbvString;
  max_limit: number | TbvString;
  actual_value?: number | string;
}

export interface ProductionBatch {
  id: string;
  batch_number: string;
  item_name: string;
  customer_name?: string;
  bom_version: string;
  sop_version: string;
  spec_version: string;
  planned_qty_kg: number;
  actual_good_qty_kg: number;
  wastage_qty_kg: number;
  actual_yield_pct: number | null;
  standard_yield_pct: number | TbvString;
  actual_unit_cost_inr: number | null;
  status: 'PLANNED' | 'IN_PROGRESS' | 'PENDING_QC' | 'COMPLETED' | 'CLOSED';
}
