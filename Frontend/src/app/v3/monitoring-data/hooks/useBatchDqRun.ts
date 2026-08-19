"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PreflightRun } from "@/app/services/api/preflightAPI";
import {
  getBatchDqRun,
  startBatchDqRun,
  pollBatchDqRun,
} from "@/app/services/api/monitoringBatchAPI";

const IN_FLIGHT = new Set(["queued", "running", "preparing", "uploading", "seeding", "validating"]);

export function isRunInFlight(status: string | null | undefined) {
  return IN_FLIGHT.has(String(status || "").toLowerCase());
}

interface UseBatchDqRunArgs {
  localProjectId: string;
  batchId: string;
  /** Run id already stored on the batch, so a reopened tab resumes polling. */
  initialRunId: string | null;
  onRunChange?: (run: PreflightRun | null) => void;
}

export function useBatchDqRun({
  localProjectId,
  batchId,
  initialRunId,
  onRunChange,
}: UseBatchDqRunArgs) {
  const [run, setRun] = useState<PreflightRun | null>(null);
  const [loading, setLoading] = useState(Boolean(initialRunId));
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notify = useRef(onRunChange);
  notify.current = onRunChange;

  const publish = useCallback((next: PreflightRun | null) => {
    setRun(next);
    notify.current?.(next);
  }, []);

  // Load whatever run the batch already points at, and resume polling if live.
  useEffect(() => {
    let cancelled = false;
    if (!initialRunId) {
      publish(null);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }
    setLoading(true);
    getBatchDqRun(localProjectId, batchId, initialRunId)
      .then(async (res) => {
        if (cancelled) return;
        const first = res?.data || null;
        publish(first);
        if (first && isRunInFlight(first.status)) {
          const done = await pollBatchDqRun(localProjectId, batchId, first.id, {
            onProgress: (r) => {
              if (!cancelled) publish(r);
            },
          });
          if (!cancelled) publish(done);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the run");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [localProjectId, batchId, initialRunId, publish]);

  const start = useCallback(
    async (lane: "auto" | "local" = "auto") => {
      setStarting(true);
      setError(null);
      try {
        const started = await startBatchDqRun(localProjectId, batchId, { lane });
        const runId = started?.data?.runId;
        if (!runId) throw new Error("Could not start the data quality check");

        const first = await getBatchDqRun(localProjectId, batchId, runId);
        if (first?.data) publish(first.data);

        const done =
          first?.data && !isRunInFlight(first.data.status)
            ? first.data
            : await pollBatchDqRun(localProjectId, batchId, runId, { onProgress: publish });
        publish(done);
        return done;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Data quality check failed");
        return null;
      } finally {
        setStarting(false);
      }
    },
    [localProjectId, batchId, publish],
  );

  return {
    run,
    loading,
    starting,
    error,
    start,
    inFlight: isRunInFlight(run?.status),
  };
}

export default useBatchDqRun;
