// src/app/utils/anomalyDetection.ts

import { PARAMETER_THRESHOLDS, MODEL_WEIGHTS, findThresholdConfig } from "@/app/config/thresholds.config";
import { 
  AnomalyDetection, 
  ParameterAnomaly, 
  DQAResult, 
  FetchedDataRow 
} from "@/types/dataQuality.types";

/**
 * Simulates heuristic model detection based on threshold rules
 */
const heuristicDetection = (value: number, min: number, max: number): boolean => {
  return value < min || value > max;
};

/**
 * Simulates statistical model detection (Z-score based)
 * In production, this would use actual statistical analysis
 */
const statisticalDetection = (
  value: number, 
  min: number, 
  max: number
): boolean => {
  const mean = (min + max) / 2;
  const stdDev = (max - min) / 6; // Assuming 3-sigma rule
  const zScore = Math.abs((value - mean) / stdDev);
  return zScore > 2; // Anomaly if beyond 2 standard deviations
};

/**
 * Simulates deep learning model detection
 * In production, this would call an ML model endpoint
 */
const deepLearningDetection = (
  value: number, 
  min: number, 
  max: number
): boolean => {
  // Simulated ML confidence with some randomness
  const deviation = Math.abs(value - (min + max) / 2);
  const maxDeviation = (max - min) / 2;
  const normalizedDeviation = deviation / maxDeviation;
  
  // Add slight randomness to simulate ML uncertainty
  const mlConfidence = normalizedDeviation + (Math.random() * 0.1 - 0.05);
  return mlConfidence > 0.7;
};

/**
 * Determines severity based on threshold breach
 */
const determineSeverity = (
  value: number,
  config: any
): "normal" | "warning" | "critical" => {
  const { min, max, criticalMin, criticalMax } = config;

  // Critical breach
  if (criticalMin && value < criticalMin) return "critical";
  if (criticalMax && value > criticalMax) return "critical";

  // Warning breach
  if (value < min || value > max) return "warning";

  return "normal";
};

/**
 * Performs anomaly detection using multiple models
 */
export const detectAnomaly = (
  value: number,
  parameter: string
): AnomalyDetection => {
  // Use fuzzy matching to find config
  const config = findThresholdConfig(parameter);
  
  if (!config) {
    console.warn(`No threshold config found for parameter: "${parameter}"`);
    return {
      isAnomaly: false,
      severity: "normal",
      confidence: 0,
      models: {
        heuristic: false,
        statistical: false,
        deepLearning: false
      }
    };
  }

  const { min, max } = config;

  // Run all three models
  const heuristic = heuristicDetection(value, min, max);
  const statistical = statisticalDetection(value, min, max);
  const deepLearning = deepLearningDetection(value, min, max);

  // Calculate weighted confidence
  const confidence = 
    (heuristic ? MODEL_WEIGHTS.heuristic : 0) +
    (statistical ? MODEL_WEIGHTS.statistical : 0) +
    (deepLearning ? MODEL_WEIGHTS.deepLearning : 0);

  // Anomaly if at least 2 models agree or confidence > 50%
  const isAnomaly = 
    (heuristic && statistical) || 
    (statistical && deepLearning) || 
    (heuristic && deepLearning) ||
    confidence > 0.5;

  const severity = isAnomaly ? determineSeverity(value, config) : "normal";

  // Debug logging
  if (isAnomaly) {
    console.log(`🚨 Anomaly detected:`, {
      parameter,
      value,
      threshold: `${min}-${max}`,
      severity,
      confidence: (confidence * 100).toFixed(1) + '%',
      models: { heuristic, statistical, deepLearning }
    });
  }

  return {
    isAnomaly,
    severity,
    confidence: Math.min(confidence, 1),
    models: {
      heuristic,
      statistical,
      deepLearning
    }
  };
};

/**
 * Analyzes fetched data and generates DQA report
 */
export const analyzeFetchedData = (
  data: FetchedDataRow[]
): DQAResult => {
  console.log("🔍 Starting DQA Analysis...");
  console.log("📊 Total rows to analyze:", data.length);
  
  const anomalies: ParameterAnomaly[] = [];
  const parametersToCheck = Object.keys(PARAMETER_THRESHOLDS);
  
  console.log("🎯 Parameters configured for checking:", parametersToCheck);

  // Get all column names from the data
  if (data.length > 0) {
    const dataColumns = Object.keys(data[0]).filter(
      key => !['sourceFile', 'fileDate', 'key', 'file_key', 'Datetime'].includes(key)
    );
    console.log("📋 Available columns in data:", dataColumns);
  }

  // Analyze each row
  data.forEach((row, rowIndex) => {
    // Check all columns in the row (not just predefined parameters)
    Object.keys(row).forEach((columnName) => {
      // Skip metadata columns
      if (['sourceFile', 'fileDate', 'key', 'file_key', 'Datetime'].includes(columnName)) {
        return;
      }

      const value = Number(row[columnName]);
      
      // Skip if value is not a number or doesn't exist
      if (isNaN(value) || value === null || value === undefined) {
        return;
      }

      // Try to find threshold config for this column
      const config = findThresholdConfig(columnName);
      
      if (!config) {
        // Column has no threshold defined, skip it
        return;
      }

      const detection = detectAnomaly(value, columnName);

      // Only record if anomaly detected
      if (detection.isAnomaly) {
        anomalies.push({
          parameter: columnName,
          currentValue: value,
          threshold: {
            min: config.min,
            max: config.max,
            criticalMin: config.criticalMin,
            criticalMax: config.criticalMax
          },
          unit: config.unit,
          detection,
          timestamp: row.Datetime ? String(row.Datetime) : row.fileDate,
          sourceFile: row.sourceFile,
          status: "pending",
        });
      }
    });
  });

  // Calculate summary statistics
  const summary = {
    critical: anomalies.filter(a => a.detection.severity === "critical").length,
    warning: anomalies.filter(a => a.detection.severity === "warning").length,
    normal: data.length * parametersToCheck.length - anomalies.length
  };

  const totalChecks = data.length * parametersToCheck.length;
  const overallScore = Math.max(
    0, 
    Math.round(((totalChecks - anomalies.length) / totalChecks) * 100)
  );

  console.log("✅ DQA Analysis Complete:");
  console.log(`   - Anomalies Found: ${anomalies.length}`);
  console.log(`   - Critical: ${summary.critical}`);
  console.log(`   - Warning: ${summary.warning}`);
  console.log(`   - Overall Score: ${overallScore}%`);

  return {
    totalRecords: data.length,
    anomaliesDetected: anomalies.length,
    parametersChecked: parametersToCheck.length,
    overallScore,
    anomalies,
    summary
  };
};