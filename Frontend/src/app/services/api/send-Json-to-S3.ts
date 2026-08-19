import { getMethodology_LS, getProjectId, getRegistry, getSubProjectId, getTenantId } from "@/app/utils/localStorage";
import apiClient from "../schema";

export const SendJsonTo_S3 = (data: Record<string, any>[]): Promise<any> => {
  return apiClient<any>(`templates/methodologies${getTenantId()}/${getProjectId()}/${getSubProjectId()}/registries/${getRegistry()}/methodologies/${getMethodology_LS()}/dynamic/siteData/json}`, {
    method: "POST",
    body: JSON.stringify(data),
  });
};
