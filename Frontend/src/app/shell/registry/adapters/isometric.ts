import {
  createIsometricDatapoint,
  getIsometricCertifyProject,
  getIsometricCertifyProjects,
  getIsometricDatapoints,
  getIsometricSources,
  updateIsometricDatapoint,
} from "@/app/services/api/isometricAPI";
import type {
  CreateMeasuredValueInput,
  RegistryAdapter,
  RegistryEvidenceArtifact,
  RegistryMeasuredValue,
  RegistryProject,
} from "../types";

function parseNodes(res: unknown): Record<string, unknown>[] {
  if (!res || typeof res !== "object") return [];
  const root = res as Record<string, unknown>;
  const data = root.data;
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object") {
    const inner = data as Record<string, unknown>;
    if (Array.isArray(inner.nodes)) return inner.nodes as Record<string, unknown>[];
  }
  if (Array.isArray(root.nodes)) return root.nodes as Record<string, unknown>[];
  return [];
}

function toProject(node: Record<string, unknown>): RegistryProject | null {
  const id = String(node.id || "");
  if (!id) return null;
  return {
    id,
    name: String(node.name || id),
    status: node.status ? String(node.status) : undefined,
    pathway: node.pathway ? String(node.pathway) : undefined,
    registry: "isometric",
  };
}

function toEvidence(node: Record<string, unknown>): RegistryEvidenceArtifact | null {
  const id = String(node.id || "");
  if (!id) return null;
  return {
    id,
    displayName: String(
      node.display_name || node.original_filename || node.filename || node.name || id,
    ),
    filename: node.original_filename
      ? String(node.original_filename)
      : node.filename
        ? String(node.filename)
        : undefined,
    contentType: node.content_type ? String(node.content_type) : undefined,
    projectId: node.project_id ? String(node.project_id) : undefined,
    createdAt: node.published_at
      ? String(node.published_at)
      : node.created_at
        ? String(node.created_at)
        : undefined,
  };
}

function toMeasuredValue(node: Record<string, unknown>): RegistryMeasuredValue | null {
  const id = String(node.id || "");
  if (!id) return null;
  const quantity =
    node.quantity && typeof node.quantity === "object"
      ? (node.quantity as Record<string, unknown>)
      : null;
  const magnitude = quantity?.magnitude ?? node.value ?? node.magnitude;
  const unit = quantity?.unit || node.unit || "";
  const evidenceIds = Array.isArray(node.source_ids)
    ? node.source_ids.map(String)
    : [];
  return {
    id,
    displayName: String(node.display_name || node.name || id),
    valueLabel: magnitude != null ? `${magnitude} ${unit}`.trim() : "—",
    evidenceIds,
    projectId: node.project_id ? String(node.project_id) : undefined,
  };
}

export const isometricAdapter: RegistryAdapter = {
  id: "isometric",
  async listProjects() {
    const res = await getIsometricCertifyProjects({ first: 50 });
    if (res?.success === false) {
      throw new Error(res.message || "Failed to list Isometric projects");
    }
    return parseNodes(res)
      .map(toProject)
      .filter((p): p is RegistryProject => Boolean(p))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
  async getProject(projectId: string) {
    try {
      const res = await getIsometricCertifyProject(projectId);
      const node =
        (res?.data as Record<string, unknown> | undefined) ||
        (res as Record<string, unknown> | undefined);
      if (!node || typeof node !== "object") return null;
      return toProject(node as Record<string, unknown>);
    } catch {
      return null;
    }
  },
  async listEvidenceArtifacts(projectId: string) {
    const res = await getIsometricSources({ project_id: projectId });
    return parseNodes(res)
      .map(toEvidence)
      .filter((e): e is RegistryEvidenceArtifact => Boolean(e));
  },
  async listMeasuredValues(projectId: string) {
    const res = await getIsometricDatapoints({ project_id: projectId });
    return parseNodes(res)
      .map(toMeasuredValue)
      .filter((v): v is RegistryMeasuredValue => Boolean(v));
  },
  async createMeasuredValue(input: CreateMeasuredValueInput) {
    // Omit measured_at by default — Isometric rejects future timestamps and
    // local/server clock skew often trips "cannot be in the future".
    const payload: Record<string, unknown> = {
      project_id: input.projectId,
      display_name: input.displayName,
      description: input.description || input.displayName,
      type: input.type || "REPORTED",
      quantity: { magnitude: input.magnitude, unit: input.unit },
      source_ids: input.evidenceIds || [],
      supplier_reference_id:
        input.supplierReferenceId ||
        `minrv_dp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ...(input.quantityKind ? { quantity_kind: input.quantityKind } : {}),
    };
    if (input.measuredAt) {
      const ms = Date.parse(input.measuredAt);
      if (Number.isFinite(ms) && ms <= Date.now() - 60 * 60 * 1000) {
        payload.measured_at = input.measuredAt;
      }
    }
    const res = await createIsometricDatapoint(payload);
    const node =
      (res?.data as Record<string, unknown> | undefined) ||
      (res as Record<string, unknown> | undefined) ||
      {};
    const mapped = toMeasuredValue(node as Record<string, unknown>);
    if (!mapped) {
      throw new Error("Datapoint created but response missing id");
    }
    return mapped;
  },
  async updateMeasuredValueEvidence(valueId: string, evidenceIds: string[]) {
    const res = await updateIsometricDatapoint(valueId, { source_ids: evidenceIds });
    const node =
      (res?.data as Record<string, unknown> | undefined) ||
      (res as Record<string, unknown> | undefined) ||
      {};
    return toMeasuredValue({ ...node, id: valueId, source_ids: evidenceIds });
  },
};
