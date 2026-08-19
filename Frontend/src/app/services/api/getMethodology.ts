import { getProjectId, getSubProjectId, getTenantId } from "@/app/utils/localStorage";
import apiClient from "../schema";
export interface SchemaResponse {
  ok: boolean;
  methodologies: string[];
}

export async function getMethodology(
  selectedRegistry: string | null
): Promise<SchemaResponse> {
  const tenantId = getTenantId() || "default";
  const projectId = getProjectId() || "default";
  const subProjectId = getSubProjectId() || "default";
  return apiClient<SchemaResponse>(
    `${tenantId}/${projectId}/${subProjectId}/registries/${selectedRegistry}/methodologies`
  );
}
