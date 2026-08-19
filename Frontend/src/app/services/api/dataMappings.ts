import apiClient from "../schema";
import { getProjectId, getTenantId, getSubProjectId } from "@/app/utils/localStorage";

// Existing fetch function
// API functions (imported from separate file)
export const FetchMappingData = (startDate: string, endDate: string): Promise<any> => {
  const subprojectId = getSubProjectId();
  console.log("📥 Fetching data with subprojectId:", subprojectId);
  
  return apiClient<any>(`s3data/${getTenantId()}/${getProjectId()}/fetch?startDate=${startDate}&endDate=${endDate}&subproject_id=${subprojectId}`, {
    method: "GET"
  });
};


  export const SaveMappingData = (data: any): Promise<any> => {
    return apiClient(
      `s3data/${getTenantId()}/${getProjectId()}/update`,
      {
        method: "POST",
        body: JSON.stringify(data),
      }
    );
  };

  export const SaveMappingMetadata = (mappings: any): Promise<any> => {
    return apiClient(
      `data-mappings/save`,
      {
        method: "POST",
        body: JSON.stringify({
          subprojectId: getSubProjectId(),
          projectId: getProjectId(),
          mappings
        }),
      }
    );
  };

  export const GetMappingMetadata = (subprojectId: string): Promise<any> => {
    return apiClient(
      `data-mappings/${subprojectId}`,
      {
        method: "GET"
      }
    );
  };
