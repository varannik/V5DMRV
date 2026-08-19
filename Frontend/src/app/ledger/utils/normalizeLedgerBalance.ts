import { formatCredits, parseCreditQuantity } from "@/app/utils/creditUnits";
import type {
  NormalizedCreditBalance,
  NormalizedCreditQuantity,
  RegistryCode,
} from "../types/normalizedCredit";

type ProjectBalanceRow = {
  project_id?: string;
  project?: { name?: string };
  active_credits_total?: unknown;
};

type BalanceTotals = {
  active_credits_total?: unknown;
  retired_credits_total?: unknown;
};

type LedgerBalancePayload = {
  data?: {
    total?: BalanceTotals;
    project_balances?: ProjectBalanceRow[];
  };
  total?: BalanceTotals;
  project_balances?: ProjectBalanceRow[];
};

function toQuantity(registry: RegistryCode, raw: unknown): NormalizedCreditQuantity {
  const q = (raw || {}) as { credit_kgs?: number; credits?: number };
  const creditKgs = parseCreditQuantity(q);
  const displayTonnes = creditKgs / 1000;
  return {
    registry,
    creditKgs,
    displayTonnes,
    displayLabel: formatCredits(creditKgs),
  };
}

/** Map GET /api/ledger/:registry/balance envelope → NormalizedCreditBalance */
export function normalizeLedgerBalance(
  registry: RegistryCode,
  payload: unknown,
): NormalizedCreditBalance | null {
  if (!payload || typeof payload !== "object") return null;

  const root = payload as LedgerBalancePayload;
  const inner = root.data?.total ? root.data : root;
  const total = inner.total ?? root.data?.total;
  if (!total) return null;

  const projectRows =
    inner.project_balances ?? root.data?.project_balances ?? root.project_balances ?? [];

  const byProject = projectRows
    .filter((row) => row?.project_id)
    .map((row) => ({
      projectId: row.project_id as string,
      active: toQuantity(registry, row.active_credits_total),
    }));

  return {
    registry,
    activeTotal: toQuantity(registry, total.active_credits_total),
    retiredTotal: toQuantity(registry, total.retired_credits_total),
    byProject: byProject.length > 0 ? byProject : undefined,
  };
}
