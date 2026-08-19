import apiClient from "../schema"; // adjust path if needed
import {
  getMethodology_LS,
  getProjectId,
  getSubProjectId,
  getTenantId,
} from "@/app/utils/localStorage";

export async function uploadCSV(file: File): Promise<any> {
  console.log("upload");
  const formData = new FormData();
  formData.append("file", file);
  formData.append("csv_type", "methodology_measurements");
  formData.append("methodology_code", `${getMethodology_LS()}`);
  // for (const [key, value] of formData.entries()) {
  //   console.log("FormData Entry:", key, value);
  // }

  return apiClient<any>(`measurements/upload-csv`, {
    method: "POST",
    body: formData,
  });
}
export async function uploadJson(data: any): Promise<any> {
  return apiClient<any>(`measurements/upload-json`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getCSVData(): Promise<any> {
  // Use the new S3 calculation data endpoint that returns data in wide format
  const projectId = getProjectId();
  const subprojectId = getSubProjectId();
  const methodology = getMethodology_LS();
  
  // ✅ Get project start/end dates to filter data
  const startDate = localStorage.getItem("projectStartDate") || "";
  const endDate = localStorage.getItem("projectEndDate") || "";
  
  console.log('🔥 getCSVData - Using S3 calculation endpoint:', {
    projectId,
    subprojectId,
    methodology,
    startDate,
    endDate
  });
  
  // Build URL with date parameters
  let url = `s3data/${projectId}/calculation-data?subproject_id=${subprojectId}&methodology=${methodology}`;
  
  if (startDate && endDate) {
    url += `&start_date=${startDate}&end_date=${endDate}`;
    console.log('📅 Filtering by project date range:', startDate, 'to', endDate);
  }
  
  return apiClient<any>(url);
}

export async function UpdateCSVData(data: any): Promise<any> {
  return apiClient<any>(`measurements/upload-json`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function RunValidation(): Promise<any> {
  // ✅ FIX: Add source=manual to validate only Manual Input data
  return apiClient<any>(
    `validate-measurements?subproject_id=${getSubProjectId()}&methodology_code=${getMethodology_LS()}&source=manual`
  );
}

export async function RunValidationWithData(payload: any): Promise<any> {
  // ✅ NEW: Send current table data for validation (don't read from DB)
  return apiClient<any>(`validate-measurements-direct`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function RunManualValidation(data: any): Promise<any> {
  return apiClient<any>(`measurements/upload-json`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function RunManualVerification(data: any): Promise<any> {
  return apiClient<any>(`measurements/upload-json`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getManualInput(): Promise<any> {
  // ✅ Load saved measurements or generate template from manual-input endpoint
  const tenantId = getTenantId();
  const methodology = getMethodology_LS();
  const subprojectId = getSubProjectId();
  
  console.log('🔍🔍🔍 getManualInput called with:', {
    tenantId,
    methodology,
    subprojectId
  });
  
  const url = `manual-input/${tenantId}/${methodology}/${subprojectId}`;
  console.log('🔍 Fetching from URL:', url);
  
  try {
    const response = await apiClient<any>(url);
    const data = response?.data || response;
    
    console.log('📦 API response:', {
      dataType: typeof data,
      isArray: Array.isArray(data),
      length: data?.length,
      source: response?.source,
      firstRow: data?.[0]
    });
    
    // ✅ Transform lowercase keys to UPPERCASE for frontend compatibility
    if (data && Array.isArray(data)) {
      console.log('🔄 Transforming', data.length, 'rows to UPPERCASE keys');
      const transformed = data.map((row: any) => {
        // Parse metadata to extract source if it exists there
        let metadataObj: any = {};
        try {
          if (typeof row.metadata === 'string') {
            metadataObj = JSON.parse(row.metadata);
          } else if (typeof row.metadata === 'object') {
            metadataObj = row.metadata || {};
          }
        } catch (e) {
          // Ignore parse errors
        }
        
        // Derive source from multiple possible locations
        const sourceValue = row.source || row.SOURCE || metadataObj.source || metadataObj.calculationType || '';
        
        return {
          TIMESTAMP: row.timestamp,
          TENANT_ID: row.tenant_id,
          TENANT_NAME: row.tenant_name,
          PROJECT_ID: row.project_id,
          PROJECT_NAME: row.project_name,
          SUBPROJECT_ID: row.subproject_id,
          SUBPROJECT_NAME: row.subproject_name,
          METHODOLOGY_CODE: row.methodology_code,
          DATA_CATEGORY: row.data_category,
          PARAMETER: row.parameter,
          DESCRIPTION: row.description,
          VALUE: row.value,
          UNIT: row.unit,
          DATA_TYPE: row.data_type,
          FREQUENCY: row.frequency,
          MEASUREMENT_METHOD: row.measurement_method,
          VALIDATION_RULES: row.validation_rules,
          UNCERTAINTY: row.uncertainty,
          METADATA: row.metadata,
          measurement_id: row.measurement_id, // Keep lowercase for backend
          // 🔥 FIX: Include source fields for row coloring
          source: sourceValue,
          SOURCE: sourceValue,
          // Include other calculation-related fields
          is_calculated: row.is_calculated || metadataObj.is_calculated,
          predicted_value: row.predicted_value || metadataObj.predicted_value,
          confidence: row.confidence || metadataObj.confidence,
          calculationMethod: row.calculationMethod || metadataObj.calculationMethod,
        };
      });
      console.log('✅ Transformation complete. Returning', transformed.length, 'rows');
      console.log('🎨 Sample source values:', transformed.slice(0, 3).map((r: any) => ({ param: r.PARAMETER, source: r.source })));
      return transformed;
    }
    
    return data;
  } catch (error: any) {
    console.error('❌❌❌ ERROR in getManualInput:', error);
    console.error('❌ Error message:', error?.message);
    throw error;
  }
}

/**
 * Delete a specific parameter from the database
 * Used when user deletes an LCA entry to sync with database
 */
export async function deleteParameter(subprojectId: string, parameter: string): Promise<any> {
  console.log(`🗑️ Deleting parameter '${parameter}' from database for subproject ${subprojectId}`);
  
  return apiClient<any>(`measurements/${subprojectId}/parameter/${encodeURIComponent(parameter)}`, {
    method: "DELETE",
  });
}
 