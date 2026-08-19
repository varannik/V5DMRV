"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCalculationGraph } from "../services/calculationService";
import type { CalculationGraphPayload } from "../types/calculation";

interface UseCalculationGraphResult {
  graph: CalculationGraphPayload | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useCalculationGraph(removalId: string | null): UseCalculationGraphResult {
  const [graph, setGraph] = useState<CalculationGraphPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    if (!removalId) {
      setGraph(null);
      return;
    }
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchCalculationGraph(removalId);
      if (id === requestId.current) setGraph(next);
    } catch (err) {
      if (id === requestId.current) {
        setError(err instanceof Error ? err.message : "Failed to load calculation graph");
        setGraph(null);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [removalId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { graph, loading, error, refresh };
}
