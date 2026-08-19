export type RegistryCode = "isometric" | "puro" | "verra";

export type LedgerNavTab =
  | "overview"
  | "batches"
  | "deliver"
  | "transfer"
  | "retire"
  | "activity"
  | "buy";

export type LedgerTab = LedgerNavTab | "buy-success" | "buy-cancel" | "mock-checkout" | "certificate";

export type LedgerRegistry = RegistryCode | "all";

export interface NormalizedCreditQuantity {
  registry: RegistryCode;
  creditKgs: number;
  displayTonnes: number;
  displayLabel: string;
}

export interface NormalizedCreditBatch {
  registry: RegistryCode;
  id: string;
  serialNumber?: string;
  status: "ACTIVE" | "SPLIT" | "RETIRED" | "DELIVERED" | string;
  creditKgs: number;
  projectId?: string;
  projectName?: string;
  registryProjectId?: string;
  vintage?: string;
  methodology?: string;
}

export interface NormalizedCreditBalance {
  registry: RegistryCode;
  activeTotal: NormalizedCreditQuantity;
  retiredTotal: NormalizedCreditQuantity;
  byProject?: { projectId: string; active: NormalizedCreditQuantity }[];
}

export const LEDGER_NAV_TABS: LedgerNavTab[] = [
  "overview",
  "batches",
  "deliver",
  "transfer",
  "retire",
  "activity",
  "buy",
];

export const LEDGER_TABS: LedgerTab[] = [
  ...LEDGER_NAV_TABS,
  "buy-success",
  "buy-cancel",
  "mock-checkout",
  "certificate",
];

export const LEDGER_TAB_LABELS: Record<LedgerTab, string> = {
  overview: "Credit Overview",
  batches: "Credit Batches",
  deliver: "Deliver Credits",
  transfer: "Transfer Credits",
  retire: "Retire Credits",
  activity: "Activity",
  buy: "Buy Credits",
  "buy-success": "Purchase complete",
  "buy-cancel": "Purchase cancelled",
  "mock-checkout": "Mock Stripe checkout",
  certificate: "Certificate",
};

export function ledgerNavTab(tab: LedgerTab): LedgerNavTab {
  if (
    tab === "buy-success" ||
    tab === "buy-cancel" ||
    tab === "mock-checkout" ||
    tab === "certificate"
  ) {
    return tab === "certificate" ? "activity" : "buy";
  }
  return tab;
}

export function isLedgerNavTab(value: string | null): value is LedgerNavTab {
  return LEDGER_NAV_TABS.includes(value as LedgerNavTab);
}

export function isLedgerTab(value: string | null): value is LedgerTab {
  return LEDGER_TABS.includes(value as LedgerTab);
}

export const REGISTRY_CODES: RegistryCode[] = ["isometric", "puro", "verra"];

export const REGISTRY_LABELS: Record<RegistryCode, string> = {
  isometric: "Isometric",
  puro: "Puro.earth",
  verra: "Verra",
};

export function isLedgerRegistry(value: string | null): value is LedgerRegistry {
  return value === "all" || REGISTRY_CODES.includes(value as RegistryCode);
}

export function normalizeRegistryCode(name: string | null | undefined): RegistryCode | null {
  if (!name) return null;
  const key = name.toLowerCase().replace(/\.earth$/i, "").trim();
  if (key === "isometric" || key === "iso") return "isometric";
  if (key === "puro") return "puro";
  if (key === "verra") return "verra";
  return null;
}
