"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getEntryProvenance,
  type ProvenanceRecord,
} from "@/app/services/api/monitoringBatchAPI";

/**
 * Provenance for every input this entry filled from raw monitoring data,
 * indexed for the chips on Components / Datapoints.
 */
export function useEntryProvenance(localProjectId: string | null, entryId: string | null) {
  const [records, setRecords] = useState<ProvenanceRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!localProjectId || !entryId) {
      setRecords([]);
      return;
    }
    setLoading(true);
    try {
      const res = await getEntryProvenance(localProjectId, entryId);
      setRecords(Array.isArray(res?.data) ? res.data : []);
    } catch {
      // Provenance is additive: a failure just means no chips.
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [localProjectId, entryId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const byComponentInput = useMemo(() => {
    const map = new Map<string, ProvenanceRecord>();
    // Rows arrive newest-first, so the first write per key wins.
    for (const r of records) {
      const key = `${r.componentId}::${r.inputKey}`;
      if (!map.has(key)) map.set(key, r);
    }
    return map;
  }, [records]);

  const byDatapoint = useMemo(() => {
    const map = new Map<string, ProvenanceRecord>();
    for (const r of records) {
      if (r.datapointId && !map.has(r.datapointId)) map.set(r.datapointId, r);
    }
    return map;
  }, [records]);

  const byComponent = useMemo(() => {
    const map = new Map<string, ProvenanceRecord[]>();
    for (const r of records) {
      const list = map.get(r.componentId);
      if (list) list.push(r);
      else map.set(r.componentId, [r]);
    }
    return map;
  }, [records]);

  return { records, loading, refresh, byComponentInput, byDatapoint, byComponent };
}

export default useEntryProvenance;
