"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addProjectEmissionComponent,
  deleteProjectEmissionComponent,
  getExistingProjectEmissions,
  getProjectEmissionBlueprints,
  type EmissionBlueprint,
  type ExistingEmissionComponent,
} from "@/app/services/api/isometricAPI";
import { kgToTonnes } from "../utils/format";

interface UseProjectEmissionsResult {
  components: ExistingEmissionComponent[];
  blueprints: EmissionBlueprint[];
  totalTonnes: number;
  loading: boolean;
  blueprintsLoading: boolean;
  adding: boolean;
  deletingId: string | null;
  error: string | null;
  refresh: () => Promise<void>;
  addComponent: (
    blueprint: EmissionBlueprint,
    inputValues: Record<string, number>,
  ) => Promise<{ success: boolean; error?: string }>;
  deleteComponent: (componentId: string) => Promise<boolean>;
}

export function useProjectEmissions(
  isometricProjectId: string | null,
): UseProjectEmissionsResult {
  const [components, setComponents] = useState<ExistingEmissionComponent[]>([]);
  const [blueprints, setBlueprints] = useState<EmissionBlueprint[]>([]);
  const [loading, setLoading] = useState(false);
  const [blueprintsLoading, setBlueprintsLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchComponents = useCallback(async () => {
    if (!isometricProjectId) {
      setComponents([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await getExistingProjectEmissions(isometricProjectId);
      setComponents(res.data?.components ?? []);
    } catch (err) {
      console.error(err);
      setError("Failed to load project emissions.");
      setComponents([]);
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId]);

  const fetchBlueprints = useCallback(async () => {
    setBlueprintsLoading(true);
    try {
      const res = await getProjectEmissionBlueprints();
      setBlueprints(res.data ?? []);
    } catch (err) {
      console.error(err);
    } finally {
      setBlueprintsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchComponents();
  }, [fetchComponents]);

  useEffect(() => {
    fetchBlueprints();
  }, [fetchBlueprints]);

  const totalTonnes = useMemo(
    () =>
      components.reduce((sum, c) => {
        if (c.co2eKg == null) return sum;
        return sum + kgToTonnes(c.co2eKg);
      }, 0),
    [components],
  );

  const addComponent = useCallback(
    async (blueprint: EmissionBlueprint, inputValues: Record<string, number>) => {
      if (!isometricProjectId) {
        return { success: false, error: "No project selected" };
      }
      setAdding(true);
      try {
        const inputs = blueprint.inputs.map((inp) => ({
          inputKey: inp.inputKey,
          displayName: inp.displayName,
          value: inputValues[inp.inputKey],
          compatibleUnit: inp.compatibleUnit || undefined,
        }));
        const res = await addProjectEmissionComponent({
          isometricProjectId,
          blueprintKey: blueprint.key,
          inputs,
        });
        if (res.success) {
          await fetchComponents();
          return { success: true };
        }
        const errMsg =
          res.errors?.map((e: { inputKey?: string; step?: string; error?: string }) =>
            `${e.inputKey || e.step}: ${e.error}`,
          ).join("; ") || "Failed to add component";
        return { success: false, error: errMsg };
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : "Add failed",
        };
      } finally {
        setAdding(false);
      }
    },
    [fetchComponents, isometricProjectId],
  );

  const deleteComponent = useCallback(
    async (componentId: string) => {
      setDeletingId(componentId);
      try {
        const res = await deleteProjectEmissionComponent(componentId);
        if (res.success) {
          setComponents((prev) => prev.filter((c) => c.id !== componentId));
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        setDeletingId(null);
      }
    },
    [],
  );

  return {
    components,
    blueprints,
    totalTonnes,
    loading,
    blueprintsLoading,
    adding,
    deletingId,
    error,
    refresh: fetchComponents,
    addComponent,
    deleteComponent,
  };
}
