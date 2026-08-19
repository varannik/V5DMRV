import { GET_DASHBOARDDATAVALIDATION_URL } from "@/app/constant/apiConstant";
import apiClient from "../schema";

export interface SchemaResponse {
  ok: boolean;
  registries: string[];
}

export async function getDashboardDatavalidation(): Promise<SchemaResponse> {
  return apiClient<SchemaResponse>(GET_DASHBOARDDATAVALIDATION_URL);
}
