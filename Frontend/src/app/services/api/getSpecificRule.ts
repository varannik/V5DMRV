import { getProjectId, getSubProjectId, getTenantId } from "@/app/utils/localStorage";
import apiClient from "../schema";


export async function getSpecificRule(
  registry: string,
  methodology: string
): Promise<any> {
  return apiClient<any>(
    `${getTenantId()}/${getProjectId()}/${getSubProjectId()}/registry/registries/${registry}/methodologies/${methodology}`
  );
}
