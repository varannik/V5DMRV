"use client";

import { useCallback, useEffect, useState } from "react";
import { getLedgerBalance } from "@/app/services/api/ledgerAPI";
import type { NormalizedCreditBalance, RegistryCode } from "../types/normalizedCredit";
import { normalizeLedgerBalance } from "../utils/normalizeLedgerBalance";

export function useCreditBalance(registry: RegistryCode) {
  const [balance, setBalance] = useState<NormalizedCreditBalance | null>(null);
  const [organisationName, setOrganisationName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getLedgerBalance(registry);
      if (!res?.success) {
        throw new Error("Failed to load credit balance");
      }
      const normalized = normalizeLedgerBalance(registry, res.data);
      if (!normalized) {
        throw new Error("Unexpected balance response from registry");
      }
      setBalance(normalized);
      const org = (res.data as { organisation?: { name?: string } })?.organisation;
      setOrganisationName(org?.name ?? null);
    } catch (err) {
      setBalance(null);
      setOrganisationName(null);
      setError(err instanceof Error ? err.message : "Failed to load credit balance");
    } finally {
      setLoading(false);
    }
  }, [registry]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { balance, organisationName, loading, error, refresh };
}
