"use client";

import { useCallback, useEffect, useState } from "react";
import { getLedgerCreditBatches } from "@/app/services/api/ledgerAPI";
import type { NormalizedCreditBatch, RegistryCode } from "../types/normalizedCredit";
import { normalizeLedgerBatchPage } from "../utils/normalizeLedgerBatches";

const ACTIVE_PAGE_SIZE = 100;

export function useActiveBatches(registry: RegistryCode) {
  const [batches, setBatches] = useState<NormalizedCreditBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const collected: NormalizedCreditBatch[] = [];
      let cursor: string | undefined;
      let hasNext = true;

      while (hasNext) {
        const params: Record<string, string> = { first: String(ACTIVE_PAGE_SIZE) };
        if (cursor) params.after = cursor;

        const res = await getLedgerCreditBatches(registry, params);
        if (!res?.success) {
          throw new Error(
            (res as { message?: string })?.message || "Failed to load credit batches",
          );
        }

        const page = normalizeLedgerBatchPage(registry, res.data);
        collected.push(...page.batches.filter((b) => String(b.status).toUpperCase() === "ACTIVE"));
        hasNext = page.hasNextPage && !!page.endCursor;
        cursor = page.endCursor;
      }

      setBatches(collected);
    } catch (err) {
      setBatches([]);
      setError(err instanceof Error ? err.message : "Failed to load active batches");
    } finally {
      setLoading(false);
    }
  }, [registry]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { batches, loading, error, refresh };
}
