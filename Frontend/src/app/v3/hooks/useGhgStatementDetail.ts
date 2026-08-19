"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getIsometricGhgStatement,
  getIsometricMonitoringRequirements,
  getIsometricRemovals,
} from "@/app/services/api/isometricAPI";
import { parseApiNodes, parseApiRecord } from "../utils/parseApi";
import type { IsometricRemoval } from "../types/v3";
import type { GhgStatementRecord, MonitoringRequirement } from "../ghg-statements/types";
import { normalizeStatement, removalsForStatement } from "../ghg-statements/types";

interface UseGhgStatementDetailOptions {
  statementId: string;
  isometricProjectId: string | null;
}

export function useGhgStatementDetail({
  statementId,
  isometricProjectId,
}: UseGhgStatementDetailOptions) {
  const [statement, setStatement] = useState<GhgStatementRecord | null>(null);
  const [allRemovals, setAllRemovals] = useState<IsometricRemoval[]>([]);
  const [monitoringRequirements, setMonitoringRequirements] = useState<MonitoringRequirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!statementId) return;
    setLoading(true);
    setError(null);
    try {
      const [statementRes, removalsRes, monitoringRes] = await Promise.all([
        getIsometricGhgStatement(statementId).catch(() => null),
        getIsometricRemovals(
          isometricProjectId ? { project_id: isometricProjectId } : undefined,
        ).catch(() => null),
        isometricProjectId
          ? getIsometricMonitoringRequirements(isometricProjectId).catch(() => null)
          : Promise.resolve(null),
      ]);

      const record = parseApiRecord<Record<string, unknown>>(statementRes);
      setStatement(record ? normalizeStatement(record) : null);

      setAllRemovals(parseApiNodes<IsometricRemoval>(removalsRes));

      const monitoringNodes = parseApiNodes<Record<string, unknown>>(monitoringRes);
      setMonitoringRequirements(
        monitoringNodes.map((node) => ({
          id: String(node.id || node.requirement_id || node.key || Math.random()),
          name: String(node.display_name || node.name || node.title || "Requirement"),
          description: node.description ? String(node.description) : undefined,
          status: node.status ? String(node.status) : undefined,
          fulfilled:
            node.fulfilled === true ||
            String(node.status || "").toLowerCase() === "complete" ||
            String(node.status || "").toLowerCase() === "fulfilled",
        })),
      );
    } catch (err) {
      console.error(err);
      setError("Failed to load GHG statement detail.");
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId, statementId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const linkedRemovals = useMemo(() => {
    if (!statement) return [];
    return removalsForStatement(allRemovals, statement);
  }, [allRemovals, statement]);

  return {
    statement,
    linkedRemovals,
    monitoringRequirements,
    loading,
    error,
    refresh,
  };
}
