"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { listIssues, replyToIssue, resolveIssue } from "@/app/services/api/parityAPI";
import type { VvbIssue } from "../types";
import { isBlockingSeverity, isOpenIssue } from "../types";

interface UseVvbIssuesOptions {
  localProjectId: string | null;
}

export function useVvbIssues({ localProjectId }: UseVvbIssuesOptions) {
  const [allIssues, setAllIssues] = useState<VvbIssue[]>([]);
  const [filter, setFilter] = useState<string>("open");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!localProjectId) {
      setAllIssues([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await listIssues(localProjectId);
      setAllIssues((res?.issues || []) as VvbIssue[]);
    } catch (err) {
      console.error(err);
      setError("Failed to load VVB issues.");
      setAllIssues([]);
    } finally {
      setLoading(false);
    }
  }, [localProjectId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const issues = useMemo(() => {
    if (filter === "all") return allIssues;
    if (filter === "open") return allIssues.filter(isOpenIssue);
    return allIssues.filter((issue) => issue.status === filter);
  }, [allIssues, filter]);

  const openIssues = useMemo(() => allIssues.filter(isOpenIssue), [allIssues]);
  const blockingIssues = useMemo(
    () => openIssues.filter((issue) => isBlockingSeverity(issue.severity)),
    [openIssues],
  );
  const criticalCount = useMemo(
    () =>
      allIssues.filter(
        (issue) => issue.severity === "critical" && issue.status !== "resolved",
      ).length,
    [allIssues],
  );

  const reply = useCallback(
    async (issueId: string, body: string) => {
      await replyToIssue(issueId, body.trim());
      await refresh();
    },
    [refresh],
  );

  const resolve = useCallback(
    async (issueId: string) => {
      await resolveIssue(issueId);
      await refresh();
    },
    [refresh],
  );

  return {
    issues,
    allIssues,
    openIssues,
    blockingIssues,
    criticalCount,
    filter,
    setFilter,
    loading,
    error,
    refresh,
    reply,
    resolve,
  };
}
