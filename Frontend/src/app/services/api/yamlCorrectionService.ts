/**
 * ============================================================
 * Frontend Service: Apply YAML Corrections
 * ============================================================
 * Client-side YAML correction service that mirrors backend logic
 * ============================================================
 */

import { API_BASE_URL } from '../schema';

/**
 * Apply YAML corrections to measurements (client-side)
 * This ensures data is always corrected, even when fetching from DB
 */
export const applyYAMLCorrections = async (
  measurements: any[],
  methodologyCode: string
): Promise<any[]> => {
  try {
    console.log(`🔧 CLIENT-SIDE: Auto-correcting ${measurements.length} measurements...`);
    
    if (!methodologyCode || measurements.length === 0) {
      return measurements;
    }

    // Call backend to apply corrections
    const response = await fetch(`${API_BASE_URL}corrections/apply-array`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        measurements: measurements,
        methodology_code: methodologyCode
      })
    });

    if (!response.ok) {
      console.warn('⚠️ Backend correction failed, returning original data');
      return measurements;
    }

    const data = await response.json();
    
    if (data.success && data.corrected) {
      console.log(`✅ CLIENT-SIDE: Applied corrections to ${data.corrected.length} measurements`);
      return data.corrected;
    }

    return measurements;
  } catch (error) {
    console.warn('⚠️ Auto-correction failed, returning original data:', error);
    return measurements;
  }
};

export default {
  applyYAMLCorrections
};

