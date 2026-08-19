export const KG_PER_CREDIT = 1000;

export function kgToTonnes(kg: number): number {
  return kg / KG_PER_CREDIT;
}

export function tonnesToKg(tonnes: number): number {
  return Math.round(tonnes * KG_PER_CREDIT);
}

export function formatCredits(kg: number, decimals = 3): string {
  return `${kgToTonnes(kg).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} tCO₂e`;
}

export function parseCreditQuantity(q: { credit_kgs?: number; credits?: number }): number {
  if (q.credit_kgs != null) return q.credit_kgs;
  if (q.credits != null) return tonnesToKg(q.credits);
  return 0;
}
