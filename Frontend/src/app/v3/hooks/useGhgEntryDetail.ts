"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getIsometricComponent,
  getIsometricDatapoints,
  getIsometricRemoval,
  getIsometricRemovalComponentAttributions,
  getIsometricSources,
} from "@/app/services/api/isometricAPI";
import type { IsometricRemoval } from "../types/v3";
import { parseApiNodes, parseApiRecord } from "../utils/parseApi";
import type { RemovalComponent, RemovalDatapoint, RemovalSource } from "../ghg-entries/types";
import {
  mergeComponentDetail,
  normalizeAttributionNode,
} from "../ghg-entries/utils/componentTree";

interface UseGhgEntryDetailOptions {
  removalId: string;
  isometricProjectId: string | null;
}

interface UseGhgEntryDetailResult {
  removal: IsometricRemoval | null;
  components: RemovalComponent[];
  datapoints: RemovalDatapoint[];
  sources: RemovalSource[];
  /** All project sources (for pickers), not only those linked to this entry. */
  projectSources: RemovalSource[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

function normalizeDatapoint(
  node: Record<string, unknown>,
  componentById: Map<string, RemovalComponent>,
  sourceNameById: Map<string, string>,
): RemovalDatapoint | null {
  const id = String(node.id || "");
  if (!id) return null;

  const quantity =
    node.quantity && typeof node.quantity === "object"
      ? (node.quantity as Record<string, unknown>)
      : null;
  const magnitude = quantity?.magnitude ?? node.value ?? node.magnitude;
  const unit = quantity?.unit || node.unit || node.compatible_unit || "";
  const value =
    magnitude != null
      ? `${Number(magnitude).toLocaleString()} ${unit}`.trim()
      : "—";

  const componentId = String(
    node.component_id || node.componentId || node.parent_component_id || "",
  );
  const component = componentById.get(componentId);
  const hasValue = magnitude != null && !Number.isNaN(Number(magnitude));

  const rawSourceIds = node.source_ids || node.sourceIds;
  const sourceIds = Array.isArray(rawSourceIds) ? rawSourceIds.map(String) : [];
  const sourceName =
    sourceIds.length > 0
      ? sourceIds.map((sid) => sourceNameById.get(sid) || sid).join(", ")
      : String(node.source_name || node.source_id || "—");

  return {
    id,
    name: String(node.display_name || node.name || node.quantity_kind || id),
    value,
    componentName: component?.displayName || "—",
    componentId: componentId || "—",
    sourceName,
    sourceIds,
    status: hasValue ? "complete" : "missing",
  };
}

function normalizeSource(node: Record<string, unknown>): RemovalSource | null {
  const id = String(node.id || "");
  if (!id) return null;
  return {
    id,
    name: String(node.display_name || node.original_filename || node.filename || node.name || id),
    filename: node.original_filename
      ? String(node.original_filename)
      : node.filename
        ? String(node.filename)
        : undefined,
    contentType: node.content_type ? String(node.content_type) : undefined,
    uploadedAt: node.published_at
      ? String(node.published_at)
      : node.created_at
        ? String(node.created_at)
        : undefined,
  };
}

function collectDatapointIdsFromComponents(components: RemovalComponent[]): Set<string> {
  const ids = new Set<string>();
  for (const c of components) {
    for (const inp of c.inputs || []) {
      if (inp.datapointId) ids.add(String(inp.datapointId));
    }
  }
  return ids;
}

export function useGhgEntryDetail({
  removalId,
  isometricProjectId,
}: UseGhgEntryDetailOptions): UseGhgEntryDetailResult {
  const [removal, setRemoval] = useState<IsometricRemoval | null>(null);
  const [components, setComponents] = useState<RemovalComponent[]>([]);
  const [datapoints, setDatapoints] = useState<RemovalDatapoint[]>([]);
  const [sources, setSources] = useState<RemovalSource[]>([]);
  const [projectSources, setProjectSources] = useState<RemovalSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!removalId) return;
    setLoading(true);
    setError(null);

    try {
      const [removalRes, attributionsRes, datapointsRes, sourcesRes] = await Promise.all([
        getIsometricRemoval(removalId).catch(() => null),
        getIsometricRemovalComponentAttributions(removalId).catch(() => null),
        isometricProjectId
          ? getIsometricDatapoints({ project_id: isometricProjectId }).catch(() => null)
          : Promise.resolve(null),
        isometricProjectId
          ? getIsometricSources({ project_id: isometricProjectId }).catch(() => null)
          : getIsometricSources().catch(() => null),
      ]);

      const removalRecord =
        parseApiRecord<IsometricRemoval>(removalRes) ||
        ({ id: removalId } as IsometricRemoval);
      setRemoval(removalRecord);

      const attributionNodes = parseApiNodes<Record<string, unknown>>(attributionsRes);
      let normalizedComponents = attributionNodes
        .map(normalizeAttributionNode)
        .filter((c): c is RemovalComponent => Boolean(c));

      if (normalizedComponents.length > 0) {
        const enriched = await Promise.all(
          normalizedComponents.map(async (c) => {
            if (!/^cmp_/i.test(c.id)) return c;
            try {
              const res = await getIsometricComponent(c.id);
              const detail = parseApiRecord<Record<string, unknown>>(res);
              return detail ? mergeComponentDetail(c, detail) : c;
            } catch {
              return c;
            }
          }),
        );
        normalizedComponents = enriched;
      }
      setComponents(normalizedComponents);

      const componentById = new Map(normalizedComponents.map((c) => [c.id, c]));
      const linkedDpIds = collectDatapointIdsFromComponents(normalizedComponents);

      const allSources = parseApiNodes<Record<string, unknown>>(sourcesRes)
        .map(normalizeSource)
        .filter((s): s is RemovalSource => Boolean(s));
      setProjectSources(allSources);
      const sourceNameById = new Map(allSources.map((s) => [s.id, s.name]));

      const allDatapoints = parseApiNodes<Record<string, unknown>>(datapointsRes);
      const linkedDatapoints = allDatapoints
        .filter((dp) => {
          const id = String(dp.id || "");
          if (linkedDpIds.size > 0 && id && linkedDpIds.has(id)) return true;
          const compId = String(dp.component_id || dp.componentId || "");
          return !compId || componentById.has(compId);
        })
        .map((dp) => normalizeDatapoint(dp, componentById, sourceNameById))
        .filter((dp): dp is RemovalDatapoint => Boolean(dp));
      setDatapoints(linkedDatapoints);

      const datapointSourceIds = new Set(linkedDatapoints.flatMap((dp) => dp.sourceIds || []));
      setSources(allSources.filter((src) => datapointSourceIds.has(src.id)));
    } catch (err) {
      console.error(err);
      setError("Failed to load GHG entry detail.");
    } finally {
      setLoading(false);
    }
  }, [isometricProjectId, removalId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return useMemo(
    () => ({
      removal,
      components,
      datapoints,
      sources,
      projectSources,
      loading,
      error,
      refresh,
    }),
    [components, datapoints, error, loading, projectSources, refresh, removal, sources],
  );
}
