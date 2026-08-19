import apiClient from "../schema";
import { getTenantId } from "@/app/utils/localStorage";
 
export const PostProjectForm = (data: any): Promise<any> => {
  return apiClient<any>("projects", {
    method: "POST",
    body: JSON.stringify(data),
  });
};


export const UpdateProject = (projectId: string, data: any): Promise<any> => {
  return apiClient<any>(`projects/${projectId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

// ✅ NEW: Update only project dates (for Data Mapping auto-sync)
export const UpdateProjectDates = (projectId: string, startDate: string, endDate: string): Promise<any> => {
  const tenantId = getTenantId();
  
  if (!tenantId) {
    console.error("❌ Cannot update project dates: No tenant ID found");
    return Promise.reject(new Error("Tenant ID not found"));
  }
  
  console.log(`📅 Updating project ${projectId} dates:`, { startDate, endDate, tenantId });
  
  return apiClient<any>(`projects/${projectId}`, {
    method: "PUT",
    body: JSON.stringify({
      tenant_id: tenantId,
      start_date: startDate,
      end_date: endDate
    }),
  });
};

export const DeleteProject = (projectId: string): Promise<any> => {
  const tenantId = getTenantId();
  return apiClient<any>(`projects/${projectId}?tenant_id=${tenantId}`, {
    method: "DELETE",
  });
};

