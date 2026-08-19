import apiClient from "../schema";
import { getProjectId, getTenantId } from "@/app/utils/localStorage";

export const PostSubProject = (data: any): Promise<any> => {
  return apiClient<any>(`subprojects`, {
    method: "POST",
    body: JSON.stringify(data),
  });
};

export const GetSubProjects = (
  tenantId: string,
  projectId: string
): Promise<any> => {
  return apiClient<any>(`subprojects/${tenantId}/${projectId}`, {
    method: "GET",
  });
};

export const UpdateSubProject = (
  subprojectId: string,
  data: any
): Promise<any> => {
  return apiClient<any>(`subprojects/${subprojectId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
};

export const DeleteSubProject = (subprojectId: string): Promise<any> => {
  const tenantId = getTenantId();
  const projectId = getProjectId();
  return apiClient<any>(`subprojects/${subprojectId}?tenant_id=${tenantId}&project_id=${projectId}`, {
    method: "DELETE",
  });
};

export const GetProjects = (tenantId: string, registry?: string): Promise<any> => {
  const url = registry 
    ? `projects/${tenantId}?registry=${encodeURIComponent(registry)}` 
    : `projects/${tenantId}`;
  return apiClient<any>(url, {
    method: "GET",
  });
};

export const searchProjects = (
  tenantId: string,
  search: string
): Promise<any> => {
  return apiClient<any>(`projects/${tenantId}?search=${search}`, {
    method: "GET",
  });
};
