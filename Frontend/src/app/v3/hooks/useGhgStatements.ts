"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createIsometricGhgStatement,
  getIsometricGhgStatements,
  submitIsometricGhgStatement,
} from "@/app/services/api/isometricAPI";
import { deleteGhgStatement } from "@/app/services/api/parityAPI";
import { parseApiNodes, parseApiRecord } from "../utils/parseApi";
import type { GhgStatementRecord } from "../ghg-statements/types";
import { normalizeStatement } from "../ghg-statements/types";

interface UseGhgStatementsOptions {
  isometricProjectId: string | null;
}

interface CreateStatementInput {
  startOn: string;
  endOn: string;
}

export function useGhgStatements({ isometricProjectId }: UseGhgStatementsOptions) {
  const [statements, setStatements] = useState<GhgStatementRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isometricProjectId) {
      setStatements([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await getIsometricGhgStatements({ project_id: isometricProjectId });
      const nodes = parseApiNodes<Record<string, unknown>>(res).map(normalizeStatement);
      // Require project_id match — Isometric list endpoint has no project filter
      setStatements(nodes.filter((s) => s.project_id === isometricProjectId));
    } catch (err) {
      console.error(err);
      setError("Failed to load GHG statements.");
      setStatements([]);
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId]);

  useEffect(() => {
    setStatements([]);
    void refresh();
  }, [refresh]);

  const createStatement = useCallback(
    async ({ startOn, endOn }: CreateStatementInput) => {
      if (!isometricProjectId) {
        return { success: false, error: "No project selected" };
      }
      try {
        const res = await createIsometricGhgStatement({
          project_id: isometricProjectId,
          start_on: startOn,
          end_on: endOn,
          end_date: endOn,
        });
        const created = parseApiRecord<Record<string, unknown>>(res);
        await refresh();
        return {
          success: true,
          statementId: created?.id ? String(created.id) : undefined,
        };
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : "Failed to create statement",
        };
      }
    },
    [isometricProjectId, refresh],
  );

  const submitStatement = useCallback(
    async (statementId: string, reportUrl: string) => {
      await submitIsometricGhgStatement(statementId, { report_url: reportUrl.trim() });
      await refresh();
    },
    [refresh],
  );

  const deleteStatement = useCallback(
    async (statementId: string) => {
      try {
        await deleteGhgStatement(statementId);
        setStatements((prev) => prev.filter((s) => s.id !== statementId));
        return { success: true as const };
      } catch (err) {
        return {
          success: false as const,
          error:
            err instanceof Error
              ? err.message
              : "Failed to delete statement. Submitted statements cannot be deleted in Isometric.",
        };
      }
    },
    [],
  );

  return {
    statements,
    loading,
    error,
    refresh,
    createStatement,
    submitStatement,
    deleteStatement,
  };
}
