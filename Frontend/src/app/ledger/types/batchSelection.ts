import type { IsometricCreditBatchQuantity } from "@/app/services/api/isometricTypes";

export interface BatchSelection {
  batchId: string;
  creditQuantityKg: number;
}

export function selectionsToPayload(
  selections: BatchSelection[],
): IsometricCreditBatchQuantity[] {
  return selections
    .filter((s) => s.creditQuantityKg > 0)
    .map((s) => ({
      credit_batch_id: s.batchId,
      credit_quantity_kg: s.creditQuantityKg,
    }));
}

export function totalSelectionKg(selections: BatchSelection[]): number {
  return selections.reduce((sum, s) => sum + s.creditQuantityKg, 0);
}
