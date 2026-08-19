import {
  normalizeRegistryCode,
  type LedgerRegistry,
  type RegistryCode,
} from "../types/normalizedCredit";
/** Registries with live ledger adapter support (Phase 0–3). */
export const LEDGER_ENABLED_REGISTRIES: RegistryCode[] = ["isometric"];

/** Phase 0–3: ledger UI is Isometric-only. */
export const LEDGER_ACTIVE_REGISTRY: RegistryCode = "isometric";

export function getDmrvConnectedRegistries(): RegistryCode[] {
  if (typeof window === "undefined") return [];

  const codes = new Set<RegistryCode>();
  for (const key of ["verifiedRegistry", "selectedRegistry", "registry"]) {
    const code = normalizeRegistryCode(localStorage.getItem(key));
    if (code) codes.add(code);
  }
  return Array.from(codes);
}

export function isLedgerRegistryEnabled(registry: LedgerRegistry): registry is RegistryCode {
  return registry !== "all" && LEDGER_ENABLED_REGISTRIES.includes(registry);
}

export function resolveDefaultLedgerRegistry(_stored: LedgerRegistry): LedgerRegistry {
  return LEDGER_ACTIVE_REGISTRY;
}

export function coerceLedgerRegistry(registry: LedgerRegistry | string | null): LedgerRegistry {
  if (registry === LEDGER_ACTIVE_REGISTRY) return LEDGER_ACTIVE_REGISTRY;
  return LEDGER_ACTIVE_REGISTRY;
}

export function registryLabel(registry: LedgerRegistry): string {
  if (registry === "all") return "All connected";
  return (
    {
      isometric: "Isometric",
      puro: "Puro.earth",
      verra: "Verra",
    }[registry] ?? registry
  );
}

export function isIsometricLedgerConnected(): boolean {
  return getDmrvConnectedRegistries().includes("isometric");
}
