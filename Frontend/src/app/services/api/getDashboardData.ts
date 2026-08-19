import apiClient from "../schema";
import { getProjectId, getTenantId, getSubProjectId } from "@/app/utils/localStorage";

export async function allpressuremetricsData(): Promise<any> {
  const projectstartdate = localStorage.getItem("visualizationStartDate") || localStorage.getItem("projectStartDate");
  const projectEndDate = localStorage.getItem("visualizationEndDate") || localStorage.getItem("projectEndDate");
  const subprojectId = getSubProjectId();
  
  console.log("📊 Fetching pressure metrics with:", {
    startDate: projectstartdate,
    endDate: projectEndDate,
    subprojectId
  });
  
  return apiClient<any>(`visualization/${getTenantId()}/${getProjectId()}/all-pressure-metrics?startDate=${projectstartdate}&endDate=${projectEndDate}&subprojectId=${subprojectId}`);
}

export async function allFlowMetricsData(): Promise<any> {
  const projectstartdate = localStorage.getItem("visualizationStartDate") || localStorage.getItem("projectStartDate");
  const projectEndDate = localStorage.getItem("visualizationEndDate") || localStorage.getItem("projectEndDate");
  const subprojectId = getSubProjectId();

  console.log("📊 Fetching flow metrics with:", {
    startDate: projectstartdate,
    endDate: projectEndDate,
    subprojectId
  });

  return apiClient<any>(
    `visualization/${getTenantId()}/${getProjectId()}/all-flow-metrics?startDate=${projectstartdate}&endDate=${projectEndDate}&subprojectId=${subprojectId}`
  );
}

export async function recordstatistics(): Promise<any> {
  const projectstartdate = localStorage.getItem("visualizationStartDate") || localStorage.getItem("projectStartDate");
  const projectEndDate = localStorage.getItem("visualizationEndDate") || localStorage.getItem("projectEndDate");
  const subprojectId = getSubProjectId();

  console.log("📊 Fetching record statistics with:", {
    startDate: projectstartdate,
    endDate: projectEndDate,
    subprojectId
  });

  return apiClient<any>(
    `visualization/${getTenantId()}/${getProjectId()}/record-statistics?startDate=${projectstartdate}&endDate=${projectEndDate}&subprojectId=${subprojectId}`
  );
}
