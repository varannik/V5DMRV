import apiClient from "../schema";
import { getMethodology_LS, getSubProjectId, getProjectStartDate, getProjectEndDate } from "@/app/utils/localStorage";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);

export const CalculateEngine = async (): Promise<any> => {
  // ✅ FIX: Use project date range from localStorage instead of hardcoded today/tomorrow
  const projectStartDate = getProjectStartDate();
  const projectEndDate = getProjectEndDate();
  
  if (!projectStartDate || !projectEndDate) {
    const error = "Project start date and end date are required for calculation!";
    console.error("❌", error);
    throw new Error(error);
  }
  
  console.log("📅 Using project date range:", {
    startDate: projectStartDate,
    endDate: projectEndDate
  });
  
  // ✅ Use project dates for calculation
  const startTime = dayjs(projectStartDate).utc().format("YYYY-MM-DD") + "T00:00:00Z";
  const endTime = dayjs(projectEndDate).utc().format("YYYY-MM-DD") + "T23:59:59Z";
  
  const payload = {
    subprojectId: getSubProjectId(),
    methodologyCode: getMethodology_LS(),
    startTime: startTime,
    endTime: endTime,
  };

  try {
    console.log("🔄 CalculateEngine: Sending payload:", payload);
    
    const response = await apiClient<any>(`calculate`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    console.log("✅ CalculateEngine: Response received:", response);

    // ✅ Store jobId with consistent key name
    if (response?.jobId) {
      localStorage.setItem("jobId", response.jobId);
      console.log("✅ Job ID stored in localStorage as 'jobId':", response.jobId);
    } else {
      console.warn("⚠️ No jobId in response:", response);
    }

    return response; // still return the API response
  } catch (error) {
    console.error("❌ Error in CalculateEngine:", error);
    throw error;
  }
};

