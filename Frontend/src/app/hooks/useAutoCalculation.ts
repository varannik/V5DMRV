/**
 * Auto-Recalculation Hook
 * Automatically triggers diagnostics recalculation when data changes
 */

import { useEffect, useRef } from 'react';
import { message } from 'antd';

interface AutoCalculationOptions {
  enabled: boolean;
  debounceMs?: number;
  onCalculate: () => Promise<void>;
}

export const useAutoCalculation = (
  data: any[],
  options: AutoCalculationOptions
) => {
  const { enabled, debounceMs = 2000, onCalculate } = options;
  const timeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);
  const previousDataRef = useRef<string>('');
  const isCalculatingRef = useRef(false);

  useEffect(() => {
    if (!enabled || !data || data.length === 0) return;

    const currentDataString = JSON.stringify(data);
    
    // Skip if data hasn't changed
    if (currentDataString === previousDataRef.current) return;
    
    // Skip if already calculating
    if (isCalculatingRef.current) return;

    // Clear existing timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Set new timeout for debounced calculation
    timeoutRef.current = setTimeout(async () => {
      console.log('🔄 Auto-calculation: Data changed, triggering recalculation...');
      previousDataRef.current = currentDataString;
      isCalculatingRef.current = true;

      try {
        await onCalculate();
        console.log('✅ Auto-calculation: Complete');
      } catch (error) {
        console.error('❌ Auto-calculation: Error', error);
        message.error('Auto-calculation failed. Please try manual recalculation.');
      } finally {
        isCalculatingRef.current = false;
      }
    }, debounceMs);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [data, enabled, debounceMs, onCalculate]);

  return {
    isAutoCalculating: isCalculatingRef.current
  };
};

