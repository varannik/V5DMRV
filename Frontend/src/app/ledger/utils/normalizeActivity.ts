import { parseCreditQuantity } from "@/app/utils/creditUnits";
import type {
  IsometricDelivery,
  IsometricRetirement,
  IsometricTransfer,
} from "@/app/services/api/isometricTypes";

export type ActivityType = "delivery" | "transfer" | "retirement";

export interface NormalizedActivityItem {
  id: string;
  type: ActivityType;
  date?: string;
  creditKgs: number;
  counterparty?: string;
  certificateUrl?: string;
  notes?: string;
}

function pickDate(...values: (string | undefined)[]): string | undefined {
  return values.find(Boolean);
}

export function normalizeDelivery(item: IsometricDelivery): NormalizedActivityItem {
  return {
    id: item.id,
    type: "delivery",
    date: pickDate(item.delivered_at),
    creditKgs: parseCreditQuantity(item.credit_batch_size_total || {}),
    counterparty: item.to_organisation?.name || item.order_id,
    certificateUrl: item.url,
    notes: item.notes,
  };
}

export function normalizeTransfer(item: IsometricTransfer): NormalizedActivityItem {
  return {
    id: item.id,
    type: "transfer",
    date: pickDate(item.transferred_at),
    creditKgs: 0,
    counterparty: item.to_organisation?.name || item.from_organisation?.name,
    certificateUrl: item.url,
    notes: item.notes,
  };
}

export function normalizeRetirement(item: IsometricRetirement): NormalizedActivityItem {
  return {
    id: item.id,
    type: "retirement",
    date: pickDate(item.retired_at),
    creditKgs: 0,
    counterparty: item.beneficiary_organisation?.name,
    certificateUrl: item.url,
    notes: item.notes,
  };
}

export function mergeActivityItems(items: NormalizedActivityItem[]): NormalizedActivityItem[] {
  return [...items].sort((a, b) => {
    const aTime = a.date ? new Date(a.date).getTime() : 0;
    const bTime = b.date ? new Date(b.date).getTime() : 0;
    return bTime - aTime;
  });
}

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  delivery: "Delivery",
  transfer: "Transfer",
  retirement: "Retirement",
};
