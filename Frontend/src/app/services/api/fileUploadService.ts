import { API_BASE_URL } from '../schema';

/**
 * Frontend API Service: File Upload Measurements
 * Handles communication with backend file upload endpoints
 */

/**
 * Save file upload measurements (bulk insert)
 * ✅ AUTO-CORRECTS units and data types from YAML before saving
 */
export const saveFileUploadMeasurements = async (
  measurements: any[],
  methodologyCode?: string
) => {
  try {
    console.log(`📤 Saving ${measurements.length} file upload measurements...`);
    console.log(`📤 Methodology code:`, methodologyCode || 'Not provided');
    console.log(`📤 First measurement:`, measurements[0]);

    const response = await fetch(`${API_BASE_URL}file-upload/measurements`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ 
        measurements,
        methodology_code: methodologyCode // ✅ Send to backend for auto-correction
      }),
    });

    console.log(`📤 Response status:`, response.status);
    console.log(`📤 Response content-type:`, response.headers.get('content-type'));

    // Get raw text first to debug JSON parsing issues
    const responseText = await response.text();
    console.log(`📤 Raw response (first 200 chars):`, responseText.substring(0, 200));
    console.log(`📤 Raw response length:`, responseText.length);

    if (!response.ok) {
      let errorMessage = `HTTP error! status: ${response.status}`;
      try {
        const error = JSON.parse(responseText);
        errorMessage = error.message || errorMessage;
      } catch (parseError) {
        console.error('❌ Failed to parse error response:', parseError);
        console.error('❌ Raw error text:', responseText);
      }
      throw new Error(errorMessage);
    }

    // Parse the response text
    let data;
    try {
      data = JSON.parse(responseText);
      console.log("✅ File upload measurements saved:", data);
    } catch (parseError) {
      console.error('❌ Failed to parse success response:', parseError);
      console.error('❌ Raw text was:', responseText);
      throw new Error(`Invalid JSON response from server: ${responseText.substring(0, 100)}`);
    }

    return data;
  } catch (error) {
    console.error("❌ Error saving file upload measurements:", error);
    throw error;
  }
};

/**
 * Get all file upload measurements for a subproject
 */
export const getFileUploadMeasurements = async (subprojectId: string) => {
  try {
    console.log(`📥 Fetching file upload measurements for subproject: ${subprojectId}`);

    const response = await fetch(
      `${API_BASE_URL}file-upload/measurements/${subprojectId}`,
      {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || `HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log(`✅ Retrieved ${data.count} file upload measurements`);

    return data.data;
  } catch (error) {
    console.error("❌ Error fetching file upload measurements:", error);
    throw error;
  }
};

/**
 * Delete all file upload measurements for a subproject
 */
export const deleteFileUploadMeasurements = async (subprojectId: string) => {
  try {
    console.log(`🗑️ Deleting file upload measurements for subproject: ${subprojectId}`);

    const response = await fetch(
      `${API_BASE_URL}file-upload/measurements/${subprojectId}`,
      {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || `HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log(`✅ Deleted ${data.count} file upload measurements`);

    return data;
  } catch (error) {
    console.error("❌ Error deleting file upload measurements:", error);
    throw error;
  }
};

/**
 * Update a single file upload measurement
 */
export const updateFileUploadMeasurement = async (uploadId: string, updates: any) => {
  try {
    console.log(`✏️ Updating file upload measurement: ${uploadId}`);

    const response = await fetch(
      `${API_BASE_URL}file-upload/measurements/${uploadId}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updates),
      }
    );

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || `HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log("✅ File upload measurement updated");

    return data.data;
  } catch (error) {
    console.error("❌ Error updating file upload measurement:", error);
    throw error;
  }
};

/**
 * Validate file upload measurements for a subproject
 */
export const validateFileUploadMeasurements = async (
  subprojectId: string,
  methodologyCode: string
) => {
  try {
    console.log(`🔍 Validating file upload measurements...`);
    console.log(`🔍 Subproject: ${subprojectId}`);
    console.log(`🔍 Methodology: ${methodologyCode}`);

    // Get token from localStorage
    const token = localStorage.getItem("token") || localStorage.getItem("accessToken");
    
    console.log(`🔍 Token available:`, !!token);
    
    if (!token) {
      console.warn("⚠️ No token found in localStorage, validation may fail");
    }

    const headers: HeadersInit = {
      "Content-Type": "application/json",
    };

    // Only add Authorization header if token exists
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    
    const response = await fetch(
      `${API_BASE_URL}file-upload/validate/${subprojectId}?methodology_code=${methodologyCode}`,
      {
        method: "GET",
        headers,
      }
    );

    console.log(`🔍 Response status:`, response.status);

    if (!response.ok) {
      const error = await response.json();
      console.error(`❌ Validation failed:`, error);
      throw new Error(error.message || `HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log(`✅ Validation complete:`, {
      success: data.success,
      totalRows: data.summary?.totalRows,
      validRows: data.summary?.validRows,
      invalidRows: data.summary?.invalidRows
    });

    return data;
  } catch (error) {
    console.error("❌ Error validating file upload measurements:", error);
    throw error;
  }
};


