// src/app/types/dataQuality.types.ts

export interface AnomalyDetection {
  isAnomaly: boolean;
  severity: "normal" | "warning" | "critical";
  confidence: number;
  models: {
    heuristic: boolean;
    statistical: boolean;
    deepLearning: boolean;
  };
}

export interface ParameterAnomaly {
  parameter: string;
  currentValue: number;
  threshold: {
    min: number;
    max: number;
    criticalMin?: number;
    criticalMax?: number;
  };
  unit: string;
  detection: AnomalyDetection;
  timestamp: string;
  sourceFile: string;
  status: "pending" | "acknowledged" | "corrected" | "cancelled";
  notes?: string;
}

export interface DQAResult {
  totalRecords: number;
  anomaliesDetected: number;
  parametersChecked: number;
  overallScore: number;
  anomalies: ParameterAnomaly[];
  summary: {
    critical: number;
    warning: number;
    normal: number;
  };
}

export interface FetchedDataRow {
  [key: string]: string | number | undefined;
  sourceFile: string;
  fileDate: string;
  Datetime?: string;
}