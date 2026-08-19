import {
  getPuroStatus,
  listPuroFacilities,
  getPuroFacility,
} from "@/app/services/api/puroAPI";
import type {
  CreateMeasuredValueInput,
  RegistryAdapter,
  RegistryEvidenceArtifact,
  RegistryMeasuredValue,
  RegistryProject,
} from "../types";

function toProject(node: Record<string, unknown>): RegistryProject | null {
  const id = String(node.id || "");
  if (!id) return null;
  return {
    id,
    name: String(node.label || node.name || id),
    status: node.status ? String(node.status) : undefined,
    registry: "puro",
  };
}

/**
 * Facility lookups fail for a handful of predictable setup reasons; each one has
 * a different fix, so surface the fix instead of the raw backend text.
 */
function describeFailure(raw: string): string {
  const text = raw.toLowerCase();
  if (text.includes("enable_puro_integration") || text.includes("integration is disabled")) {
    return "Puro.earth is switched off on the server (ENABLE_PURO_INTEGRATION). Enable it in the backend environment and restart, then reload this page.";
  }
  if (
    text.includes("access token is not configured") ||
    text.includes("unauthorized") ||
    text.includes("401") ||
    text.includes("no puro credentials") ||
    text.includes("not connected")
  ) {
    return "Puro.earth is not connected yet. Open Settings → Registries to save credentials and Test connection.";
  }
  if (text.includes("failed to fetch") || text.includes("networkerror")) {
    return "Cannot reach the MinRV backend to load Puro facilities. Check that the API is running.";
  }
  return raw;
}

/**
 * Prefer live status so TopBar shows “enable / connect / integrated” correctly
 * before we hit /facilities (which is blocked when the flag is off).
 */
async function assertPuroReady(): Promise<void> {
  let status: Awaited<ReturnType<typeof getPuroStatus>>;
  try {
    status = await getPuroStatus({ live: false });
  } catch (err) {
    throw new Error(
      describeFailure(err instanceof Error ? err.message : "Failed to read Puro status"),
    );
  }
  const data = status?.data;
  if (!data) return; // fall through to facilities if status shape unexpected
  if (!data.enabled) {
    throw new Error(
      "Puro.earth is switched off on the server (ENABLE_PURO_INTEGRATION). Enable it in the backend environment and restart, then reload this page.",
    );
  }
  if (!data.hasAccessToken) {
    throw new Error(
      "Puro.earth is not connected yet. Open Settings → Registries to save your Partner Client Secret (or paste a poa_ token) and Test connection.",
    );
  }
}

/**
 * Puro evidence/value mapping lands in a later epic (evidence-requests + field values).
 * Methods return empty / throw clearly so Isometric-only UI stays gated by manifest.
 */
export const puroAdapter: RegistryAdapter = {
  id: "puro",
  async listProjects() {
    await assertPuroReady();
    let res: Awaited<ReturnType<typeof listPuroFacilities>>;
    try {
      res = await listPuroFacilities();
    } catch (err) {
      throw new Error(
        describeFailure(err instanceof Error ? err.message : "Failed to list Puro facilities"),
      );
    }
    if (res?.success === false) {
      throw new Error(
        describeFailure((res as { message?: string }).message || "Failed to list Puro facilities"),
      );
    }
    return (res.list || [])
      .map(toProject)
      .filter((p): p is RegistryProject => Boolean(p))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
  async getProject(projectId: string) {
    try {
      const res = (await getPuroFacility(projectId)) as {
        data?: Record<string, unknown>;
      };
      const node = res?.data;
      if (!node || typeof node !== "object") return null;
      return toProject(node);
    } catch {
      return null;
    }
  },
  async listEvidenceArtifacts(_projectId: string): Promise<RegistryEvidenceArtifact[]> {
    // Future: map Puro evidence-requests / uploaded files
    return [];
  },
  async listMeasuredValues(_projectId: string): Promise<RegistryMeasuredValue[]> {
    // Future: map Puro expected-field values
    return [];
  },
  async createMeasuredValue(_input: CreateMeasuredValueInput): Promise<RegistryMeasuredValue> {
    throw new Error(
      "Puro measured-value create is not implemented yet — use Puro Evidence / Setup flows.",
    );
  },
  async updateMeasuredValueEvidence(
    _valueId: string,
    _evidenceIds: string[],
  ): Promise<RegistryMeasuredValue | null> {
    throw new Error(
      "Puro evidence linking is not implemented yet — use Puro Evidence / Setup flows.",
    );
  },
};
