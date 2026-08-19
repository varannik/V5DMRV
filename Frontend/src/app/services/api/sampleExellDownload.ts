import { getMethodology_LS, getProjectId, getSubProjectId, getTenantId } from "@/app/utils/localStorage";
import { API_BASE_URL } from "../schema";


export const SampleExellDownload = async (): Promise<void> => {
  try {
    // ✅ 100% DYNAMIC FIX: Get dates from localStorage (set in Data Mapping)
    const startDate = localStorage.getItem("projectStartDate");
    const endDate = localStorage.getItem("projectEndDate");
    
    console.log("📥 Downloading CSV with dates from localStorage:", { startDate, endDate });
    
    // ✅ Build URL with query parameters for dates
    let url = `${API_BASE_URL}templates/download/${getTenantId()}/${getSubProjectId()}/${getMethodology_LS()}`;
    
    // Add dates as query parameters if they exist
    const params = new URLSearchParams();
    if (startDate) params.append("start_date", startDate);
    if (endDate) params.append("end_date", endDate);
    
    if (params.toString()) {
      url += `?${params.toString()}`;
    }
    
    console.log("📥 Final download URL:", url);
   
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${JSON.parse(localStorage.getItem("jwttoken") || "null")}`,
        "Accept": "text/csv",
      },
    });
 
    if (!response.ok) {
      throw new Error(`HTTP error! Status: ${response.status}`);
    }
 
    console.log("✅ CSV download response received");
 
    const blob = await response.blob();
 
    // Trigger file download
    const downloadUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.setAttribute("download", `measurements_${getMethodology_LS()}_template.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(downloadUrl);
    
    console.log("✅ CSV file downloaded successfully");
 
  } catch (error) {
    console.error("❌ Error downloading CSV:", error);
    throw error;
  }
};

