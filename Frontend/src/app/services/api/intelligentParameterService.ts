/**
 * Intelligent Parameter API Service
 * Frontend service to call intelligent parameter generation
 */

import apiClient, { API_BASE_URL } from '../schema';

export interface IntelligentParameterRequest {
  csvData: any[];
  methodology: string;
  registry: string;
  projectDetails?: {
    project_id?: string;
    name?: string;
    location?: string;
    start_date?: string;
    end_date?: string;
    [key: string]: any;
  };
}

export interface IntelligentParameterResponse {
  success: boolean;
  methodology: string;
  registry: string;
  parameters: any[];
  summary: {
    totalParameters: number;
    dynamicCount: number;
    predictedCount: number;
    manualCount: number;
    averageConfidence: number;
  };
  timestamp: string;
}

/**
 * Generate intelligent parameters with dynamic calculation and prediction
 * 
 * @param csvData - Raw measurement data from S3
 * @param registry - Registry code (e.g., "Puro")
 * @param methodology - Methodology code (e.g., "GSC000000")
 * @param projectDetails - Project context (dates, IDs, etc.)
 * @param options - Optional flags:
 *   - skipDatabaseLCA: If true, skip loading old LCA values from database (use for regeneration)
 *   - currentLcaParams: Array of current LCA entries to use instead of database values
 */
export const generateIntelligentParameters = async (
  csvData: any[],
  registry: string,
  methodology: string,
  projectDetails?: any,
  options?: {
    skipDatabaseLCA?: boolean;
    currentLcaParams?: any[];
  }
): Promise<IntelligentParameterResponse> => {
  try {
    const { skipDatabaseLCA = false, currentLcaParams = [] } = options || {};
    
    console.log('🚀 Calling intelligent parameters API:', `${API_BASE_URL}intelligent-parameters/generate`);
    console.log('📊 Request data:', {
      csvDataRows: csvData?.length || 0,
      registry,
      methodology,
      projectDetails,
      skipDatabaseLCA,
      currentLcaParamsCount: currentLcaParams?.length || 0
    });
    console.log('🔍 Monitoring Period Tracking:');
    console.log('   📦 csvData.length sent to backend:', csvData?.length || 0);
    console.log('   📅 Project dates sent:', {
      start: projectDetails?.startDate,
      end: projectDetails?.endDate
    });
    
    // 🔥 NEW: Log current LCA params being sent
    if (currentLcaParams && currentLcaParams.length > 0) {
      console.log('🔥 Current LCA params being sent to backend:');
      currentLcaParams.forEach((p: any) => {
        console.log(`   📌 ${p.parameter || p.PARAMETER}: ${p.value || p.VALUE} ${p.unit || p.UNIT || ''}`);
      });
    }
    
    const response = await fetch(`${API_BASE_URL}intelligent-parameters/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${JSON.parse(localStorage.getItem("jwttoken") || "null")}`,
      },
      body: JSON.stringify({
        csvData,
        methodology,
        registry,
        projectDetails,
        // 🔥 NEW: Pass flags to skip old database LCA values
        skipDatabaseLCA,
        currentLcaParams
      })
    });
    
    console.log('📡 API Response status:', response.status);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ API Error:', errorText);
      throw new Error(`Failed to generate intelligent parameters: ${response.status} - ${errorText}`);
    }
    
    const result = await response.json();
    console.log('✅ API Response:', result);
    
    // 🔍 Check monitoring period in response
    const mFluidParam = result?.parameters?.find((p: any) => p.PARAMETER === 'm_fluid');
    if (mFluidParam) {
      const meta = typeof mFluidParam.METADATA === 'string' ? JSON.parse(mFluidParam.METADATA) : mFluidParam.METADATA;
      console.log('🔍 Monitoring Period in API Response:');
      console.log('   ⏰ timeSpanHours from backend:', meta?.timeSpanHours);
      console.log('   📊 totalMass from backend:', meta?.totalMass);
    }
    
    return result;
  } catch (error) {
    console.error('❌ Error generating intelligent parameters:', error);
    throw error;
  }
};

