const hasWindow = (): boolean => typeof window !== "undefined";

export const getTenantId = () => {
  if (!hasWindow()) return null;
  try {
    const data = window.localStorage.getItem("auth");
    if (!data) return null;

    const parsed = JSON.parse(data);
    return parsed?.tenantId ?? null;
  } catch (error) {
    console.error("Failed to parse auth from localStorage:", error);
    return null;
  }
};

export const getAuth = (): string | null => {
  if (!hasWindow()) return null;
  return window.localStorage.getItem("auth");
};

export const setProjectId = (id: string) => {
  if (!hasWindow()) return;
  window.localStorage.setItem("projectId", id);
};

export const getProjectId = (): string | null => {
  if (!hasWindow()) return null;
  return (
    window.localStorage.getItem("projectId") ||
    window.localStorage.getItem("selectedProjectId")
  );
};

export const setSubProjectId = (id: string) => {
  if (!hasWindow()) return;
  window.localStorage.setItem("subProjectId", id);
};

export const getSubProjectId = (): string | null => {
  if (!hasWindow()) return null;
  const keys = [
    "subProjectId",
    "selectedSubprojectId",
    "subprojectId",
    "selectedSubProjectId",
    "subproject_id",
  ];

  for (const key of keys) {
    const id = window.localStorage.getItem(key);
    if (id && id !== "null" && id !== "undefined" && id.trim() !== "") {
      return id.trim();
    }
  }

  return null;
};

export const setRegistry = (id: string) => {
  if (!hasWindow()) return;
  window.localStorage.setItem("registry", id);
};

export const getRegistry = (): string | null => {
  if (!hasWindow()) return null;
  return window.localStorage.getItem("registry");
};

export const setMethodology_LS = (id: string | null) => {
  if (!hasWindow()) return;
  if (id === null) {
    window.localStorage.removeItem("methodology");
  } else {
    window.localStorage.setItem("methodology", id);
  }
};

export const getMethodology_LS = (): string | null => {
  if (!hasWindow()) return null;
  return (
    window.localStorage.getItem("methodology") ||
    window.localStorage.getItem("selectedMethodology")
  );
};

export const getProjectStartDate = (): string | null => {
  if (!hasWindow()) return null;
  return window.localStorage.getItem("projectStartDate");
};

export const getProjectEndDate = (): string | null => {
  if (!hasWindow()) return null;
  return window.localStorage.getItem("projectEndDate");
};

export const getSubProjectName = (): string | null => {
  if (!hasWindow()) return null;
  return window.localStorage.getItem("subprojectname");
};
