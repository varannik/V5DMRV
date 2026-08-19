"use client";

import { useCallback, useEffect, useState } from "react";
import type { MonitoringBatch } from "@/app/services/api/monitoringBatchAPI";
import {
  getMonitoringBatch,
  listMonitoringBatches,
} from "@/app/services/api/monitoringBatchAPI";

interface UseMonitoringBatchesArgs {
  localProjectId: string | null;
  entryId: string;
}

export function useMonitoringBatches({ localProjectId, entryId }: UseMonitoringBatchesArgs) {
  const [batches, setBatches] = useState<MonitoringBatch[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!localProjectId || !entryId) {
      setBatches([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await listMonitoringBatches(localProjectId, entryId);
      const list = res?.data || [];
      setBatches(list);
      setActiveId((prev) => {
        if (prev && list.some((b) => b.id === prev)) return prev;
        return list[0]?.id || null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load uploads");
      setBatches([]);
    } finally {
      setLoading(false);
    }
  }, [localProjectId, entryId]);

  useEffect(() => {
    setBatches([]);
    setActiveId(null);
    void refresh();
  }, [refresh]);

  /** Replace one batch in place without refetching the whole list. */
  const patchBatch = useCallback((next: MonitoringBatch) => {
    setBatches((prev) => {
      const idx = prev.findIndex((b) => b.id === next.id);
      if (idx < 0) return [next, ...prev];
      const copy = [...prev];
      copy[idx] = { ...copy[idx], ...next };
      return copy;
    });
    setActiveId(next.id);
  }, []);

  /** Refetch a single batch, e.g. after mapping or a DQ run finishes. */
  const reloadBatch = useCallback(
    async (batchId: string) => {
      if (!localProjectId) return null;
      try {
        const res = await getMonitoringBatch(localProjectId, batchId, { preview: false });
        if (res?.data) {
          patchBatch(res.data);
          return res.data;
        }
      } catch {
        // keep the current copy — the caller surfaces its own errors
      }
      return null;
    },
    [localProjectId, patchBatch],
  );

  const active = batches.find((b) => b.id === activeId) || null;

  return {
    batches,
    active,
    activeId,
    setActiveId,
    loading,
    error,
    refresh,
    patchBatch,
    reloadBatch,
  };
}

export default useMonitoringBatches;
