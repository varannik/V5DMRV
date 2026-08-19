/**
 * Live Validation Hook
 * Validates data in real-time as user types/changes values
 */

import { useState, useEffect, useRef } from 'react';

interface ValidationRule {
  field: string;
  rule: (value: any, allData?: any) => boolean;
  message: string;
  severity: 'error' | 'warning' | 'info';
}

interface ValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
  timestamp: Date;
}

interface LiveValidationOptions {
  enabled: boolean;
  debounceMs?: number;
  rules: ValidationRule[];
}

export const useLiveValidation = (
  data: any,
  options: LiveValidationOptions
) => {
  const { enabled, debounceMs = 500, rules } = options;
  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [isValidating, setIsValidating] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

  useEffect(() => {
    if (!enabled || !data) {
      setErrors([]);
      return;
    }

    // Clear existing timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    setIsValidating(true);

    // Set new timeout for debounced validation
    timeoutRef.current = setTimeout(() => {
      console.log('🔍 Live validation: Checking data...');
      
      const newErrors: ValidationError[] = [];

      // Check if data is an array (multiple rows)
      const dataArray = Array.isArray(data) ? data : [data];
      
      dataArray.forEach((row, index) => {
        rules.forEach(rule => {
          // Get field value (support nested fields)
          const fieldValue = rule.field.split('.').reduce((obj, key) => obj?.[key], row);
          
          // Run validation rule
          const isValid = rule.rule(fieldValue, row);
          
          if (!isValid) {
            newErrors.push({
              field: `Row ${index + 1}: ${rule.field}`,
              message: rule.message,
              severity: rule.severity,
              timestamp: new Date()
            });
          }
        });
      });

      setErrors(newErrors);
      setIsValidating(false);
      
      if (newErrors.length > 0) {
        console.log(`⚠️ Live validation: Found ${newErrors.length} issues`);
      } else {
        console.log('✅ Live validation: All checks passed');
      }
    }, debounceMs);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [data, enabled, debounceMs, rules]);

  return {
    errors,
    isValidating,
    hasErrors: errors.some(e => e.severity === 'error'),
    hasWarnings: errors.some(e => e.severity === 'warning'),
    errorCount: errors.filter(e => e.severity === 'error').length,
    warningCount: errors.filter(e => e.severity === 'warning').length
  };
};

