"use client";

import { useCallback, useEffect, useState } from "react";
import { getLedgerCreditBatches } from "@/app/services/api/ledgerAPI";
import type { NormalizedCreditBatch, RegistryCode } from "../types/normalizedCredit";
import {
  filterBatchesByStatus,
  normalizeLedgerBatchPage,
  type NormalizedBatchPage,
} from "../utils/normalizeLedgerBatches";

const PAGE_SIZE = 20;

export type BatchStatusFilter = "ALL" | "ACTIVE" | "SPLIT" | "RETIRED" | "DELIVERED";

export function useCreditBatches(registry: RegistryCode, statusFilter: BatchStatusFilter) {
  const [page, setPage] = useState<NormalizedBatchPage | null>(null);
  const [batches, setBatches] = useState<NormalizedCreditBatch[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [cursorStack, setCursorStack] = useState<(string | undefined)[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(async (after?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { first: String(PAGE_SIZE) };
      if (after) params.after = after;

      const res = await getLedgerCreditBatches(registry, params);
      if (!res?.success) {
        throw new Error(
          (res as { message?: string })?.message || "Failed to load credit batches",
        );
      }

      const normalized = normalizeLedgerBatchPage(registry, res.data);
      setPage(normalized);
    } catch (err) {
      setPage(null);
      setError(err instanceof Error ? err.message : "Failed to load credit batches");
    } finally {
      setLoading(false);
    }
  }, [registry]);

  const refresh = useCallback(async () => {
    setCursor(undefined);
    setCursorStack([]);
    await fetchPage(undefined);
  }, [fetchPage]);

  const goNext = useCallback(() => {
    if (!page?.hasNextPage || !page.endCursor) return;
    setCursorStack((stack) => [...stack, cursor]);
    setCursor(page.endCursor);
  }, [cursor, page]);

  const goPrev = useCallback(() => {
    if (cursorStack.length === 0) return;
    const prevCursor = cursorStack[cursorStack.length - 1];
    setCursorStack((stack) => stack.slice(0, -1));
    setCursor(prevCursor);
  }, [cursorStack]);

  useEffect(() => {
    setCursor(undefined);
    setCursorStack([]);
  }, [registry]);

  useEffect(() => {
    fetchPage(cursor);
  }, [cursor, fetchPage]);

  useEffect(() => {
    if (page) {
      setBatches(filterBatchesByStatus(page.batches, statusFilter));
    } else {
      setBatches([]);
    }
  }, [statusFilter, page]);

  return {
    batches,
    loading,
    error,
    refresh,
    hasNextPage: !!page?.hasNextPage,
    hasPrevPage: cursorStack.length > 0,
    totalCount: page?.totalCount,
    goNext,
    goPrev,
  };
}
