import apiClient from "../schema";
import { getMethodology_LS, getProjectId, getRegistry, getSubProjectId, getTenantId } from "@/app/utils/localStorage";

export async function getAllRegistry(): Promise<any> {
  // Registries endpoint doesn't use these IDs, but the route requires them.
  // Use placeholder values if localStorage doesn't have them yet.
  const tenantId = getTenantId() || "default";
  const projectId = getProjectId() || "default";
  const subProjectId = getSubProjectId() || "default";
  return apiClient<any>(`${tenantId}/${projectId}/${subProjectId}/registries`);
}



export async function getSchemaTableData(): Promise<any> {
  return apiClient<any>(`${getTenantId()}/${getProjectId()}/${getSubProjectId()}/registries/${getRegistry()}/methodologies/${getMethodology_LS()}`);
}

