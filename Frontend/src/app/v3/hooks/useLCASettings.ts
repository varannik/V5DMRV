"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ensureIsometricLCAInitialized,
  getLCASyncStatus,
  pullIsometricLCATemplate,
  syncLCAInputs,
} from "@/app/services/api/isometricAPI";
import type { TemplateInputValues } from "../lca/utils/lcaCalculations";
import {
  buildTemplateInputStats,
  buildTemplateTotals,
  extractPrefilledInputs,
  sanitizeTemplatePayload,
} from "../lca/utils/lcaCalculations";

interface LcaInputSyncItem {
  rtcId: string;
  blueprintKey: string;
  inputKey: string;
  displayName?: string;
  value: number;
  unit: string;
  quantityKind?: string;
  componentDisplayName?: string;
  compatibleUnit?: string;
  datapointId?: string;
}

interface UseLCASettingsOptions {
  isometricProjectId: string;
  localProjectId: string | null;
}

export function useLCASettings({ isometricProjectId, localProjectId }: UseLCASettingsOptions) {
  const [lcaTemplate, setLcaTemplate] = useState<Record<string, unknown> | null>(null);
  const [templateInputValues, setTemplateInputValues] = useState<TemplateInputValues>({});
  const [lcaInitStatus, setLcaInitStatus] = useState<Record<string, unknown> | null>(null);
  const [syncStatus, setSyncStatus] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchTemplate = useCallback(async () => {
    if (!isometricProjectId) return null;
    setLoading(true);
    setError(null);
    try {
      const res = await pullIsometricLCATemplate(isometricProjectId);
      if (!res?.success || !res.data) {
        setLcaTemplate(null);
        return null;
      }

      const sanitized = sanitizeTemplatePayload(res.data as Record<string, unknown>);
      const hasTemplates = ((sanitized.templates as unknown[]) || []).length > 0;
      setLcaTemplate(sanitized);
      setLcaInitStatus({
        lcaStatus: sanitized.lcaStatus || (hasTemplates ? "ready" : "empty"),
        fallbackDestination: sanitized.fallbackDestination || "removal_data",
        projectName: sanitized.projectName || null,
      });

      if (!hasTemplates) {
        setPreparing(true);
        try {
          const ensureRes = await ensureIsometricLCAInitialized(isometricProjectId);
          if (ensureRes?.data) setLcaInitStatus(ensureRes.data);
          const retry = await pullIsometricLCATemplate(isometricProjectId);
          if (retry?.success && retry.data) {
            const retrySanitized = sanitizeTemplatePayload(retry.data as Record<string, unknown>);
            if (((retrySanitized.templates as unknown[]) || []).length > 0) {
              setLcaTemplate(retrySanitized);
              setTemplateInputValues((prev) => ({
                ...prev,
                ...extractPrefilledInputs(retrySanitized),
              }));
              return retrySanitized;
            }
          }
        } finally {
          setPreparing(false);
        }
        return sanitized;
      }

      setTemplateInputValues((prev) => ({
        ...prev,
        ...extractPrefilledInputs(sanitized),
      }));
      return sanitized;
    } catch (err) {
      console.error(err);
      setError("Failed to load LCA template from Isometric.");
      return null;
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId]);

  const fetchSyncStatus = useCallback(async () => {
    if (!localProjectId) return;
    try {
      const res = await getLCASyncStatus(localProjectId);
      if (res?.success && res.data) setSyncStatus(res.data);
    } catch {
      /* informational */
    }
  }, [localProjectId]);

  useEffect(() => {
    fetchTemplate();
    fetchSyncStatus();
  }, [fetchTemplate, fetchSyncStatus]);

  const inputStats = useMemo(
    () => buildTemplateInputStats(lcaTemplate, templateInputValues),
    [lcaTemplate, templateInputValues],
  );

  const totals = useMemo(
    () => buildTemplateTotals(lcaTemplate, templateInputValues),
    [lcaTemplate, templateInputValues],
  );

  const setInputValue = useCallback((key: string, value: number | null) => {
    setTemplateInputValues((prev) => ({ ...prev, [key]: value }));
  }, []);

  const syncInputs = useCallback(async () => {
    if (!isometricProjectId || !lcaTemplate) {
      return { success: false, error: "LCA template not loaded" };
    }

    const inputsToSync: LcaInputSyncItem[] = [];
    for (const tmpl of (lcaTemplate.templates as Record<string, unknown>[]) || []) {
      for (const group of (tmpl.groups as Record<string, unknown>[]) || []) {
        for (const comp of (group.components as Record<string, unknown>[]) || []) {
          const readyInputs: LcaInputSyncItem[] = [];
          const missing: string[] = [];
          for (const inp of (comp.inputs as Record<string, unknown>[]) || []) {
            const inputKey = String(inp.inputKey || inp.input_key || "");
            const key = `${comp.id}_${inputKey}`;
            const userVal = templateInputValues[key];
            const existingVal = (inp.currentValue as Record<string, unknown> | undefined)
              ?.magnitude;
            const finalVal =
              userVal !== null && userVal !== undefined && !Number.isNaN(userVal)
                ? userVal
                : existingVal;
            if (finalVal === null || finalVal === undefined) {
              missing.push(String(inp.displayName || inputKey));
            } else {
              readyInputs.push({
                rtcId: String(comp.id),
                blueprintKey: String(comp.blueprintKey || ""),
                inputKey,
                displayName: inp.displayName ? String(inp.displayName) : undefined,
                value: Number(finalVal),
                unit: String(inp.unit || "kg"),
                quantityKind: inp.quantityKind ? String(inp.quantityKind) : undefined,
                componentDisplayName: comp.displayName ? String(comp.displayName) : undefined,
                compatibleUnit: inp.compatibleUnit ? String(inp.compatibleUnit) : undefined,
                datapointId: inp.datapointId ? String(inp.datapointId) : undefined,
              });
            }
          }
          if (missing.length === 0 && readyInputs.length > 0) {
            inputsToSync.push(...readyInputs);
          }
        }
      }
    }

    if (inputsToSync.length === 0) {
      return { success: false, error: "Fill in all inputs for at least one complete component." };
    }

    const templateId = (lcaTemplate.templates as Record<string, unknown>[])?.[0]?.id;
    if (!templateId) {
      return { success: false, error: "LCA template is not initialized in Isometric." };
    }

    setSyncing(true);
    setSyncError(null);
    try {
      const startDate =
        (typeof window !== "undefined" && localStorage.getItem("projectStartDate")) ||
        new Date().toISOString();
      const endDate =
        (typeof window !== "undefined" && localStorage.getItem("projectEndDate")) ||
        new Date().toISOString();

      const result = await syncLCAInputs({
        isometricProjectId,
        templateId: String(templateId),
        inputs: inputsToSync,
        periodStart: startDate,
        periodEnd: endDate,
      });

      if (result?.success) {
        await fetchTemplate();
        await fetchSyncStatus();
        return { success: true };
      }

      const serverErrors = result?.data?.errors || [];
      const message =
        result?.message ||
        serverErrors.map((e: Record<string, unknown>) => e.error).join("; ") ||
        "Sync failed";
      setSyncError(message);
      return { success: false, error: message };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sync failed";
      setSyncError(message);
      return { success: false, error: message };
    } finally {
      setSyncing(false);
    }
  }, [
    fetchSyncStatus,
    fetchTemplate,
    isometricProjectId,
    lcaTemplate,
    templateInputValues,
  ]);

  const lcaStatus = String(lcaInitStatus?.lcaStatus || lcaTemplate?.lcaStatus || "draft");

  return {
    lcaTemplate,
    templateInputValues,
    inputStats,
    totals,
    lcaStatus,
    syncStatus,
    loading,
    preparing,
    syncing,
    syncError,
    error,
    refresh: fetchTemplate,
    setInputValue,
    syncInputs,
  };
}
