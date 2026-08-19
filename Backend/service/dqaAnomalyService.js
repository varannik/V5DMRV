/**
 * DQA Anomaly Detection Service
 * Integrates with DQA FastAPI service to run 3 ML models:
 * 1. Heuristic (Threshold-based)
 * 2. Statistical (IQR-based)
 * 3. Deep Learning (LSTM)
 */

import axios from 'axios';
import logger from '../logger.js';

// DQA Service Configuration
const DQA_SERVICE_URL = process.env.DQA_SERVICE_URL || 'http://localhost:8000';
const DQA_TIMEOUT = parseInt(process.env.DQA_TIMEOUT || '30000', 10); // 30 seconds

/**
 * Transform S3 data row to DQA format
 * @param {Object} row - Single row from S3 data
 * @returns {Object} - DQA-formatted data
 */
const transformToDQAFormat = (row) => {
  try {
    // Extract timestamp (handle different formats)
    const timestampField = row.Datetime || row.datetime || row.TIMESTAMP || row.timestamp;
    
    let timestamp;
    if (timestampField) {
      // Try to parse the timestamp, handle multiple formats
      try {
        // Handle DD/MM/YYYY format
        if (typeof timestampField === 'string' && timestampField.includes('/')) {
          const parts = timestampField.trim().split(/[\s\/]+/);
          if (parts.length >= 3) {
            const day = parseInt(parts[0]);
            const month = parseInt(parts[1]) - 1; // JS months are 0-indexed
            const year = parseInt(parts[2]);
            const hour = parts[3] ? parseInt(parts[3].split(':')[0]) : 0;
            const minute = parts[3] && parts[3].includes(':') ? parseInt(parts[3].split(':')[1]) : 0;
            timestamp = new Date(year, month, day, hour, minute).toISOString();
          } else {
            timestamp = new Date(timestampField).toISOString();
          }
        } else {
          timestamp = new Date(timestampField).toISOString();
        }
      } catch (e) {
        logger.warn(`Failed to parse timestamp "${timestampField}", using current time`);
        timestamp = new Date().toISOString();
      }
    } else {
      timestamp = new Date().toISOString();
    }
    
    // Extract all numeric/data fields (exclude metadata fields)
    const excludeFields = [
      'Datetime', 'datetime', 'TIMESTAMP', 'timestamp',
      'file_key', 'File Date', 'Source File', 'TENANT_ID', 'PROJECT_ID', 'SUBPROJECT_ID',
      'TENANT_NAME', 'PROJECT_NAME', 'SUBPROJECT_NAME'
    ];
    
    // Map column names to DQA expected format
    const columnMapping = {
      'CO2 Flowrate (kg/hr)': 'CO2_FLOW_RATE',
      'Water flowrate (m3/hr)': 'WATER_FLOW_RATE',
      'Liquid Tracer flowrate(L/hr)': 'LIQUID_TRACER_FLOW_RATE',
      'Injection Pressure (bar)': 'INJECTION_PRESSURE',
      'HASA-4 Tubing Pressure (bar)': 'HASA-4_TUBING_PRESSURE',
      'HASA-4 Annulus Pressure (bar)': 'HASA-4_ANNULUS_PRESSURE',
      'Water to CO2 Ratio': 'WATER_TO_CO2_RATIO',
      'CO2_Purity_percentage': 'CO2_PURITY_PERCENTAGE',
      'Total Energy (KWh)': 'TOTAL_ENERGY',
      'CO2 Totalizer(Kg)': 'CO2_TOTALIZER'
    };
    
    const data = {};
    for (const [key, value] of Object.entries(row)) {
      if (!excludeFields.includes(key) && value !== null && value !== undefined) {
        // Use mapped name if available, otherwise use original
        const mappedKey = columnMapping[key] || key.toUpperCase().replace(/[^A-Z0-9]/g, '_');
        
        // Convert to number if possible
        const numValue = parseFloat(value);
        data[mappedKey] = isNaN(numValue) ? value : numValue;
      }
    }
    
    // DEBUG: Log first transformed row
    if (!transformToDQAFormat.logged) {
      logger.info('🔍 FIRST TRANSFORMED ROW:', { timestamp, dataKeys: Object.keys(data), sampleValues: JSON.stringify(data).substring(0, 200) });
      transformToDQAFormat.logged = true;
    }
    
    return {
      timestamp,
      data
    };
  } catch (error) {
    logger.error('Error transforming row to DQA format:', error.message);
    throw error;
  }
};

/**
 * Check if DQA service is healthy
 * @returns {Promise<boolean>}
 */
export const checkDQAServiceHealth = async () => {
  try {
    const response = await axios.get(`${DQA_SERVICE_URL}/health`, {
      timeout: 5000
    });
    
    const isHealthy = response.data.status === 'healthy';
    logger.info(`DQA Service health check: ${isHealthy ? '✅ Healthy' : '⚠️ Degraded'}`, {
      status: response.data.status,
      redis_connected: response.data.redis_connected
    });
    
    return isHealthy;
  } catch (error) {
    logger.error('DQA Service health check failed:', {
      error: error.message,
      url: DQA_SERVICE_URL
    });
    return false;
  }
};

/**
 * Run heuristic anomaly detection (threshold-based)
 * @param {Object} sensorData - DQA formatted sensor data
 * @returns {Promise<Object>}
 */
const runHeuristicDetection = async (sensorData) => {
  try {
    // DEBUG: Log what we're sending (only first time)
    if (!runHeuristicDetection.debugLogged) {
      console.log('\n🔍 ============ SENDING TO DQA - FULL JSON ============');
      console.log(JSON.stringify(sensorData, null, 2));
      console.log('🔍 ===================================================\n');
      runHeuristicDetection.debugLogged = true;
    }
    
    const response = await axios.post(
      `${DQA_SERVICE_URL}/detect/heuristic`,
      sensorData,
      { timeout: DQA_TIMEOUT }
    );
    
    // DEBUG: Log response structure
    if (!runHeuristicDetection.logged) {
      logger.info(`🔍 HEURISTIC RESPONSE STRUCTURE:`, {
        hasData: !!response.data,
        hasResults: !!response.data?.results,
        resultsKeys: response.data?.results ? Object.keys(response.data.results).slice(0, 3) : [],
        sampleResult: response.data?.results ? Object.values(response.data.results)[0] : null
      });
      runHeuristicDetection.logged = true;
    }
    
    return response.data;
  } catch (error) {
    // Log FULL error details on first error only
    if (!runHeuristicDetection.errorLogged) {
      console.log('\n❌ ============ HEURISTIC ERROR ============');
      console.log('Status:', error.response?.status);
      console.log('Error Data:', JSON.stringify(error.response?.data, null, 2));
      console.log('Error Message:', error.message);
      console.log('❌ ==========================================\n');
      runHeuristicDetection.errorLogged = true;
    }
    return null;
  }
};

/**
 * Run statistical anomaly detection (IQR-based)
 * @param {Object} sensorData - DQA formatted sensor data
 * @returns {Promise<Object>}
 */
const runStatisticalDetection = async (sensorData) => {
  try {
    const response = await axios.post(
      `${DQA_SERVICE_URL}/detect/statistical`,
      sensorData,
      { timeout: DQA_TIMEOUT }
    );
    return response.data;
  } catch (error) {
    if (error.response?.status === 500) {
      logger.warn(`Statistical detection error: ${error.response?.data?.detail || error.message}`);
    }
    return null;
  }
};

/**
 * Run deep learning anomaly detection (LSTM-based)
 * @param {Object} sensorData - DQA formatted sensor data
 * @returns {Promise<Object>}
 */
const runDeepLearningDetection = async (sensorData) => {
  try {
    const response = await axios.post(
      `${DQA_SERVICE_URL}/detect/dl`,
      sensorData,
      { timeout: DQA_TIMEOUT }
    );
    return response.data;
  } catch (error) {
    if (error.response?.status === 500) {
      logger.warn(`DL detection error: ${error.response?.data?.detail || error.message}`);
    }
    return null;
  }
};

/**
 * Aggregate results from multiple models using ensemble voting
 * @param {Array} rowResults - Array of detection results per row
 * @returns {Object} - Aggregated anomaly report
 */
const aggregateResults = (rowResults) => {
  const anomalies = [];
  let totalAnomalies = 0;
  
  // Parameter-level anomaly tracking
  const parameterAnomalies = new Map();
  
  rowResults.forEach((rowResult, rowIndex) => {
    const { timestamp, heuristic, statistical, deepLearning } = rowResult;
    
    // Get all unique parameters across all models
    const allParams = new Set([
      ...Object.keys(heuristic?.results || {}),
      ...Object.keys(statistical?.results || {}),
      ...Object.keys(deepLearning?.results || {})
    ]);
    
    allParams.forEach(param => {
      const hResult = heuristic?.results?.[param];
      const sResult = statistical?.results?.[param];
      const dResult = deepLearning?.results?.[param];
      
      // DEBUG: Log first parameter check
      if (!aggregateResults.debugLogged && param) {
        logger.info(`🔍 CHECKING PARAMETER:`, {
          param,
          hResult: hResult ? { status: hResult.status, alarm: hResult.alarm_type, value: hResult.value } : null,
          sResult: sResult ? { status: sResult.status } : null,
          dResult: dResult ? { status: dResult.status } : null
        });
        aggregateResults.debugLogged = true;
      }
      
      // Count votes for anomaly (each model votes)
      let anomalyVotes = 0;
      let normalVotes = 0;
      let totalConfidence = 0;
      let modelCount = 0;
      
      // Heuristic vote
      if (hResult) {
        modelCount++;
        if (hResult.status === 'Anomaly') {
          anomalyVotes++;
          totalConfidence += 0.3; // Heuristic weight: 30%
        } else {
          normalVotes++;
        }
      }
      
      // DEBUG: Log anomaly detection
      if (hResult && hResult.status === 'Anomaly' && !aggregateResults.debugLogged) {
        logger.info('🚨 ANOMALY DETECTED:', {
          param,
          value: hResult.value,
          alarmType: hResult.alarm_type,
          status: hResult.status,
          anomalyVotes,
          modelCount
        });
        aggregateResults.debugLogged = true;
      }
      
      // Statistical vote
      if (sResult) {
        modelCount++;
        if (sResult.status === 'Anomaly') {
          anomalyVotes++;
          totalConfidence += 0.35; // Statistical weight: 35%
        } else {
          normalVotes++;
        }
      }
      
      // Deep Learning vote
      if (dResult && dResult.status !== 'WarmingUp') {
        modelCount++;
        if (dResult.status === 'Anomaly') {
          anomalyVotes++;
          totalConfidence += 0.35; // DL weight: 35%
        } else {
          normalVotes++;
        }
      }
      
      // Decision: Anomaly if ANY model detects it (for testing) 
      // In production, you might want: (anomalyVotes >= 2) for higher confidence
      const isAnomaly = anomalyVotes > 0; // Accept any single model detection
      
      if (isAnomaly) {
        totalAnomalies++;
        
        // Determine severity based on alarm types
        let severity = 'medium';
        if (hResult?.alarm_type === 'High-High' || hResult?.alarm_type === 'Low-Low') {
          severity = 'critical';
        } else if (hResult?.alarm_type === 'High' || hResult?.alarm_type === 'Low') {
          severity = 'high';
        }
        
        // Track parameter-level anomalies
        if (!parameterAnomalies.has(param)) {
          parameterAnomalies.set(param, {
            parameter: param,
            anomalyCount: 0,
            totalRecords: 0,
            severity
          });
        }
        const paramData = parameterAnomalies.get(param);
        paramData.anomalyCount++;
        paramData.totalRecords++;
        
        // Add to anomalies array
        anomalies.push({
          rowIndex,
          timestamp,
          parameter: param,
          value: hResult?.value || sResult?.value || dResult?.value,
          severity,
          confidence: parseFloat((totalConfidence * 100).toFixed(1)),
          models: {
            heuristic: hResult?.status === 'Anomaly',
            statistical: sResult?.status === 'Anomaly',
            deepLearning: dResult?.status === 'Anomaly'
          },
          alarmType: hResult?.alarm_type || 'Unknown',
          context: hResult?.context || sResult?.context || '',
          detectionDetails: {
            heuristic: hResult ? {
              status: hResult.status,
              alarmType: hResult.alarm_type,
              value: hResult.value
            } : null,
            statistical: sResult ? {
              status: sResult.status,
              alarmType: sResult.alarm_type,
              value: sResult.value
            } : null,
            deepLearning: dResult ? {
              status: dResult.status,
              value: dResult.value
            } : null
          }
        });
      } else {
        // Track normal records for parameter
        if (!parameterAnomalies.has(param)) {
          parameterAnomalies.set(param, {
            parameter: param,
            anomalyCount: 0,
            totalRecords: 0,
            severity: 'normal'
          });
        }
        parameterAnomalies.get(param).totalRecords++;
      }
    });
  });
  
  // Calculate parameter statistics
  const parameterStats = Array.from(parameterAnomalies.values()).map(stat => ({
    ...stat,
    anomalyRate: stat.totalRecords > 0 
      ? parseFloat((stat.anomalyCount / stat.totalRecords * 100).toFixed(2))
      : 0
  }));
  
  return {
    totalRecords: rowResults.length,
    anomaliesDetected: totalAnomalies,
    complianceRate: rowResults.length > 0 
      ? parseFloat(((1 - totalAnomalies / (rowResults.length * parameterAnomalies.size)) * 100).toFixed(2))
      : 100,
    anomalies,
    parameterStats,
    processingTime: rowResults.reduce((sum, r) => sum + (r.heuristic?.processing_time_ms || 0), 0)
  };
};

/**
 * Main function: Run anomaly detection on S3 fetched data
 * @param {Array} s3Data - Array of data rows from S3
 * @returns {Promise<Object>} - Anomaly detection report
 */
export const runAnomalyDetection = async (s3Data) => {
  const startTime = Date.now();
  
  try {
    logger.info(`🔍 Starting DQA anomaly detection on ${s3Data.length} records`);
    logger.info(`🔍 SAMPLE ROW 1:`, JSON.stringify(s3Data[0], null, 2));
    
    // Step 1: Check if DQA service is healthy
    const isHealthy = await checkDQAServiceHealth();
    if (!isHealthy) {
      logger.warn('⚠️ DQA service is not healthy, falling back to basic detection');
      return {
        success: false,
        error: 'DQA service is not available',
        fallbackUsed: true,
        totalRecords: s3Data.length,
        anomaliesDetected: 0,
        anomalies: []
      };
    }
    
    // Step 2: Process each row through all 3 models
    const rowResults = [];
    
    for (let i = 0; i < s3Data.length; i++) {
      const row = s3Data[i];
      
      try {
        // Transform to DQA format
        const dqaData = transformToDQAFormat(row);
        
        // Run all 3 models in parallel
        const [heuristic, statistical, deepLearning] = await Promise.all([
          runHeuristicDetection(dqaData),
          runStatisticalDetection(dqaData),
          runDeepLearningDetection(dqaData)
        ]);
        
        if (i === 0) {
          logger.info('🧪 SAMPLE MODEL RESPONSES (row 0):', {
            heuristicKeys: Object.keys(heuristic?.results || {}),
            firstHeuristicEntry: heuristic?.results ? Object.entries(heuristic.results)[0] : null,
            statisticalStatus: statistical?.status || statistical?.results ? 'OK' : 'null',
            deepLearningStatus: deepLearning?.status || deepLearning?.results ? 'OK' : 'null'
          });
        }
        
        rowResults.push({
          rowIndex: i,
          timestamp: dqaData.timestamp,
          heuristic,
          statistical,
          deepLearning
        });
        
        // Log progress every 100 rows
        if ((i + 1) % 100 === 0 || i === s3Data.length - 1) {
          logger.info(`📊 Processed ${i + 1}/${s3Data.length} records`);
        }
      } catch (error) {
        logger.error(`Error processing row ${i}:`, error.message);
        // Continue with next row
      }
    }
    
    // Step 3: Aggregate results using ensemble voting
    logger.info(`📊 About to aggregate ${rowResults.length} row results`);
    
    // DEBUG: Log first row's raw results
    if (rowResults.length > 0) {
      const firstRow = rowResults[0];
      logger.info(`🔍 FIRST ROW RAW RESULTS:`, {
        timestamp: firstRow.timestamp,
        heuristicKeys: Object.keys(firstRow.heuristic?.results || {}),
        statisticalKeys: Object.keys(firstRow.statistical?.results || {}),
        dlKeys: Object.keys(firstRow.deepLearning?.results || {}),
        sampleHeuristic: firstRow.heuristic?.results ? Object.values(firstRow.heuristic.results)[0] : null
      });
      
      // Count how many anomalies are in raw results
      let rawAnomalyCount = 0;
      if (firstRow.heuristic?.results) {
        for (const result of Object.values(firstRow.heuristic.results)) {
          if (result.status === 'Anomaly') rawAnomalyCount++;
        }
      }
      logger.info(`🔍 RAW ANOMALIES IN FIRST ROW: ${rawAnomalyCount}`);
    }
    
    const report = aggregateResults(rowResults);
    
    // Log first anomaly for debugging
    if (report.anomalies && report.anomalies.length > 0) {
      logger.info(`🚨 FIRST ANOMALY SAMPLE:`, {
        rowIndex: report.anomalies[0].rowIndex,
        parameter: report.anomalies[0].parameter,
        value: report.anomalies[0].value,
        severity: report.anomalies[0].severity,
        alarmType: report.anomalies[0].alarmType
      });
    } else {
      logger.warn(`⚠️ NO ANOMALIES FOUND in aggregation!`);
    }
    
    const processingTime = Date.now() - startTime;
    logger.info(`✅ DQA anomaly detection completed in ${processingTime}ms`);
    logger.info(`📤 DQA anomaly detection result summary:`, {
      totalRecords: report.totalRecords,
      anomaliesDetected: report.anomaliesDetected,
      complianceRate: report.complianceRate,
      anomaliesArrayLength: report.anomalies?.length || 0,
      parameterStatsCount: report.parameterStats?.length || 0
    });
    
    return {
      success: true,
      ...report,
      totalProcessingTime: processingTime,
      modelsUsed: ['heuristic', 'statistical', 'deepLearning'],
      serviceUrl: DQA_SERVICE_URL
    };
    
  } catch (error) {
    logger.error('❌ DQA anomaly detection failed:', error);
    return {
      success: false,
      error: error.message,
      totalRecords: s3Data.length,
      anomaliesDetected: 0,
      anomalies: []
    };
  }
};

/**
 * Get DQA service statistics
 * @returns {Promise<Object>}
 */
export const getDQAStatistics = async () => {
  try {
    const response = await axios.get(`${DQA_SERVICE_URL}/stats`, {
      timeout: 5000
    });
    return response.data;
  } catch (error) {
    logger.error('Failed to get DQA statistics:', error.message);
    return null;
  }
};

export default {
  runAnomalyDetection,
  checkDQAServiceHealth,
  getDQAStatistics
};

