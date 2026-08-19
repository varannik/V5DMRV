"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getLedgerDeliveries,
  getLedgerRetirements,
  getLedgerTransfers,
} from "@/app/services/api/ledgerAPI";
import type { RegistryCode } from "../types/normalizedCredit";
import { extractPaginatedNodes } from "../utils/extractPaginatedNodes";
import {
  mergeActivityItems,
  normalizeDelivery,
  normalizeRetirement,
  normalizeTransfer,
  type NormalizedActivityItem,
} from "../utils/normalizeActivity";
import type {
  IsometricDelivery,
  IsometricRetirement,
  IsometricTransfer,
} from "@/app/services/api/isometricTypes";

const PAGE_SIZE = 20;

export function useCreditActivity(registry: RegistryCode) {
  const [items, setItems] = useState<NormalizedActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cursors, setCursors] = useState<{ delivery?: string; transfer?: string; retirement?: string }>({});
  const [hasMore, setHasMore] = useState(false);

  const fetchPage = useCallback(
    async (after?: typeof cursors, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = (cursor?: string) => {
          const q: Record<string, string> = { first: String(PAGE_SIZE) };
          if (cursor) q.after = cursor;
          return q;
        };

        const [delRes, trfRes, retRes] = await Promise.all([
          getLedgerDeliveries(registry, params(after?.delivery)),
          getLedgerTransfers(registry, params(after?.transfer)),
          getLedgerRetirements(registry, params(after?.retirement)),
        ]);

        if (!delRes?.success || !trfRes?.success || !retRes?.success) {
          throw new Error("Failed to load activity");
        }

        const deliveries = extractPaginatedNodes<IsometricDelivery>(delRes.data);
        const transfers = extractPaginatedNodes<IsometricTransfer>(trfRes.data);
        const retirements = extractPaginatedNodes<IsometricRetirement>(retRes.data);

        const pageItems = mergeActivityItems([
          ...deliveries.nodes.map(normalizeDelivery),
          ...transfers.nodes.map(normalizeTransfer),
          ...retirements.nodes.map(normalizeRetirement),
        ]);

        setItems((prev) => (append ? mergeActivityItems([...prev, ...pageItems]) : pageItems));

        const nextCursors = {
          delivery: deliveries.pageInfo?.end_cursor,
          transfer: transfers.pageInfo?.end_cursor,
          retirement: retirements.pageInfo?.end_cursor,
        };
        setCursors(nextCursors);
        setHasMore(
          !!deliveries.pageInfo?.has_next_page ||
            !!transfers.pageInfo?.has_next_page ||
            !!retirements.pageInfo?.has_next_page,
        );
      } catch (err) {
        if (!append) setItems([]);
        setError(err instanceof Error ? err.message : "Failed to load activity");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [registry],
  );

  const refresh = useCallback(async () => {
    setCursors({});
    await fetchPage(undefined, false);
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore) return;
    await fetchPage(cursors, true);
  }, [cursors, fetchPage, hasMore, loadingMore]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { items, loading, loadingMore, error, hasMore, refresh, loadMore };
}
