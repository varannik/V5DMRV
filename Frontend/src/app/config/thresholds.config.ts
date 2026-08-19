// src/app/config/thresholds.config.ts

export interface ThresholdConfig {
    min: number;
    max: number;
    unit: string;
    criticalMin?: number;
    criticalMax?: number;
  }
  
  export interface ParameterThresholds {
    [key: string]: ThresholdConfig;
  }
  
  // Match EXACT column names from your data table
  // NOTE: Include both variations (original UPPERCASE and actual data column names)
  export const PARAMETER_THRESHOLDS: ParameterThresholds = {
    // ========== CO2 FLOWRATE - Tightened for demo anomalies ==========
    "CO2 FLOWRATE (KG/HR)": {
      min: 980,        // Tightened from 800 - will flag values below 980 as warnings
      max: 1070,       // Tightened from 1200 - will flag values above 1070 as warnings
      criticalMin: 940, // Will flag values below 940 as critical
      criticalMax: 1100, // Will flag values above 1100 as critical
      unit: "kg/hr"
    },
    "CO2 Flowrate (kg/hr)": {  // Exact column name from data
      min: 980,
      max: 1070,
      criticalMin: 940,
      criticalMax: 1100,
      unit: "kg/hr"
    },
    
    // ========== WATER FLOWRATE ==========
    "WATER FLOWRATE (M3/HR)": {
      min: 9.2,        // Tightened from 8.5
      max: 10.3,       // Tightened from 11.5
      criticalMin: 8.8,
      criticalMax: 10.6,
      unit: "m³/hr"
    },
    "Water flowrate (m3/hr)": {  // Exact column name from data
      min: 9.2,
      max: 10.3,
      criticalMin: 8.8,
      criticalMax: 10.6,
      unit: "m³/hr"
    },
    
    // ========== LIQUID TRACER FLOWRATE ==========
    "LIQUID TRACER FLOWRATE(L/HR)": {
      min: 0.48,       // Tightened from 0.3
      max: 0.56,       // Tightened from 0.7
      criticalMin: 0.44,
      criticalMax: 0.60,
      unit: "L/hr"
    },
    "Liquid Tracer flowrate(L/hr)": {  // Exact column name from data
      min: 0.48,
      max: 0.56,
      criticalMin: 0.44,
      criticalMax: 0.60,
      unit: "L/hr"
    },
    
    // ========== INJECTION PRESSURE ==========
    "INJECTION PRESSURE (BAR)": {
      min: 90,         // Tightened from 85
      max: 94,         // Tightened from 100
      criticalMin: 87,
      criticalMax: 96,
      unit: "bar"
    },
    "Injection Pressure (bar)": {  // Exact column name from data
      min: 90,
      max: 94,
      criticalMin: 87,
      criticalMax: 96,
      unit: "bar"
    },
    
    // ========== HASA-4 TUBING PRESSURE ==========
    "HASA-4 TUBING PRESSURE (BAR)": {
      min: 85,         // Tightened from 85
      max: 89,         // Tightened from 100
      criticalMin: 82,
      criticalMax: 91,
      unit: "bar"
    },
    "HASA-4 Tubing Pressure (bar)": {  // Exact column name from data
      min: 85,
      max: 89,
      criticalMin: 82,
      criticalMax: 91,
      unit: "bar"
    },
    
    // ========== HASA-4 ANNULUS PRESSURE - Your data shows 25-37 bar ==========
    "HASA-4 ANNULUS PRESSURE (BAR)": {
      min: 28,         // Adjusted to your actual data range
      max: 35,         // Your data: 25-37 bar
      criticalMin: 25,
      criticalMax: 38,
      unit: "bar"
    },
    "HASA-4 Annulus Pressure (bar)": {  // Exact column name from data
      min: 28,
      max: 35,
      criticalMin: 25,
      criticalMax: 38,
      unit: "bar"
    },
    
    // ========== WATER TO CO2 RATIO ==========
    "WATER TO CO2 RATIO": {
      min: 9.0,        // Tightened from 8.5
      max: 10.2,       // Tightened from 11.0
      criticalMin: 8.2,
      criticalMax: 10.8,
      unit: "ratio"
    },
    "Water to CO2 Ratio": {  // Exact column name from data
      min: 9.0,
      max: 10.2,
      criticalMin: 8.2,
      criticalMax: 10.8,
      unit: "ratio"
    },
    
    // ========== CO2 PURITY ==========
    "CO2_PURITY_PERCENTAGE": {
      min: 99.2,       // Tightened from 95 - will flag values below 99.2%
      max: 99.6,       // Tightened - will flag values above 99.6%
      criticalMin: 98.9,
      criticalMax: 99.7,
      unit: "%"
    },
    "CO2_Purity_percentage": {  // Exact column name from data
      min: 99.2,
      max: 99.6,
      criticalMin: 98.9,
      criticalMax: 99.7,
      unit: "%"
    },
    
    // ========== TOTAL ENERGY ==========
    "TOTAL ENERGY (KWH)": {
      min: 0,
      max: 300,
      criticalMin: 0,
      criticalMax: 350,
      unit: "kWh"
    },
    "Total Energy (KWh)": {  // Exact column name from data
      min: 0,
      max: 300,
      criticalMin: 0,
      criticalMax: 350,
      unit: "kWh"
    },
    
    // ========== CO2 TOTALIZER ==========
    "CO2 TOTALIZER(KG)": {
      min: 0,
      max: 60000,
      criticalMin: 0,
      criticalMax: 70000,
      unit: "kg"
    },
    "CO2 Totalizer(Kg)": {  // Exact column name from data
      min: 0,
      max: 60000,
      criticalMin: 0,
      criticalMax: 70000,
      unit: "kg"
    }
  };
  
  export const MODEL_WEIGHTS = {
    heuristic: 0.3,
    statistical: 0.4,
    deepLearning: 0.3
  };
  
  /**
   * Normalize parameter name for matching
   * Removes extra spaces, converts to uppercase for comparison
   */
  export const normalizeParameterName = (name: string): string => {
    return name.trim().toUpperCase().replace(/\s+/g, ' ');
  };
  
  /**
   * Find threshold config by parameter name (fuzzy matching)
   */
  export const findThresholdConfig = (parameterName: string): ThresholdConfig | null => {
    const normalized = normalizeParameterName(parameterName);
    
    // First try exact match
    if (PARAMETER_THRESHOLDS[parameterName]) {
      return PARAMETER_THRESHOLDS[parameterName];
    }
    
    // Try normalized match
    for (const [key, config] of Object.entries(PARAMETER_THRESHOLDS)) {
      if (normalizeParameterName(key) === normalized) {
        return config;
      }
    }
    
    return null;
  };