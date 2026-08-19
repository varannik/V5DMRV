"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dayjs, { type Dayjs } from "dayjs";
import { getIsometricRemovals } from "@/app/services/api/isometricAPI";
import type { IsometricRemoval } from "../types/v3";
import { kgToTonnes } from "../utils/format";

function parseRemovalsResponse(res: unknown): IsometricRemoval[] {
  if (!res || typeof res !== "object") return [];
  const r = res as Record<string, unknown>;
  const data = r.data as Record<string, unknown> | unknown[] | undefined;
  if (Array.isArray(data)) return data as IsometricRemoval[];
  if (data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).nodes)) {
    return (data as { nodes: IsometricRemoval[] }).nodes;
  }
  if (Array.isArray(r.nodes)) return r.nodes as IsometricRemoval[];
  return [];
}

/** Require declared project_id to match (backend enriches scoped lists). */
function matchesProject(removal: IsometricRemoval, projectId: string): boolean {
  const raw =
    removal.project_id ??
    (removal.project && typeof removal.project === "object"
      ? (removal.project as { id?: string }).id
      : undefined);
  const pid = raw != null && raw !== "" ? String(raw) : "";
  return Boolean(pid) && pid === projectId;
}

function overlapsRange(
  removal: IsometricRemoval,
  start: Dayjs | null,
  end: Dayjs | null,
): boolean {
  if (!start || !end) return true;
  const entryStart = removal.started_on ? dayjs(removal.started_on) : null;
  const entryEnd = removal.completed_on ? dayjs(removal.completed_on) : entryStart;
  if (!entryStart && !entryEnd) return true;
  const rangeStart = start.startOf("day");
  const rangeEnd = end.endOf("day");
  const eStart = (entryStart ?? entryEnd)!.startOf("day");
  const eEnd = (entryEnd ?? entryStart)!.endOf("day");
  return eStart.isBefore(rangeEnd) && eEnd.isAfter(rangeStart);
}

interface UseIsometricRemovalsOptions {
  isometricProjectId: string | null;
  dateRange: [Dayjs | null, Dayjs | null];
}

interface UseIsometricRemovalsResult {
  allRemovals: IsometricRemoval[];
  filteredRemovals: IsometricRemoval[];
  draftRemovals: IsometricRemoval[];
  totalTonnes: number;
  earliestEntryDate: Dayjs | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useIsometricRemovals({
  isometricProjectId,
  dateRange,
}: UseIsometricRemovalsOptions): UseIsometricRemovalsResult {
  const [allRemovals, setAllRemovals] = useState<IsometricRemoval[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isometricProjectId) {
      setAllRemovals([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await getIsometricRemovals({ project_id: isometricProjectId });
      const nodes = parseRemovalsResponse(res);
      // Trust API filter when present; still require project match as a safety net
      setAllRemovals(nodes.filter((r) => matchesProject(r, isometricProjectId)));
    } catch (err) {
      console.error(err);
      setError("Failed to load GHG entries.");
      setAllRemovals([]);
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId]);

  useEffect(() => {
    // Drop previous project's rows immediately so the UI never shows stale GHG data
    setAllRemovals([]);
    void refresh();
  }, [refresh]);

  const projectRemovals = allRemovals;

  const [rangeStart, rangeEnd] = dateRange;

  const filteredRemovals = useMemo(
    () => projectRemovals.filter((r) => overlapsRange(r, rangeStart, rangeEnd)),
    [projectRemovals, rangeStart, rangeEnd],
  );

  const draftRemovals = useMemo(
    () => filteredRemovals.filter((r) => !r.ghg_statement_id),
    [filteredRemovals],
  );

  const totalTonnes = useMemo(
    () =>
      filteredRemovals.reduce((sum, r) => sum + kgToTonnes(r.co2e_net_removed_kg), 0),
    [filteredRemovals],
  );

  const earliestEntryDate = useMemo(() => {
    const dates = projectRemovals
      .map((r) => r.started_on || r.completed_on)
      .filter(Boolean)
      .map((d) => dayjs(d as string));
    if (dates.length === 0) return null;
    return dates.reduce((min, d) => (d.isBefore(min) ? d : min));
  }, [projectRemovals]);

  return {
    allRemovals: projectRemovals,
    filteredRemovals,
    draftRemovals,
    totalTonnes,
    earliestEntryDate,
    loading,
    error,
    refresh,
  };
}

export { overlapsRange, matchesProject };
