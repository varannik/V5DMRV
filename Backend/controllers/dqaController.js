/**
 * DQA Controller
 * Handles anomaly detection requests using ML models
 */

import crypto from 'crypto';
import logger from '../logger.js';
import { runAnomalyDetection, checkDQAServiceHealth, getDQAStatistics } from '../service/dqaAnomalyService.js';
import s3Service from '../service/s3Service.js';
import pool from '../config/db.js';

/**
 * Generate a hash for the CSV data to use as cache key
 */
const generateDataHash = (data) => {
  try {
    const dataString = JSON.stringify(data.map(row => {
      const sortedRow = {};
      Object.keys(row).sort().forEach(key => {
        sortedRow[key] = row[key];
      });
      return sortedRow;
    }));
    return crypto.createHash('sha256').update(dataString).digest('hex');
  } catch (error) {
    logger.error('Error generating data hash:', error);
    return null;
  }
};

/**
 * POST /api/dqa/detect-anomalies
 * Run anomaly detection with DB-backed caching
 */
export const detectAnomalies = async (req, res) => {
  try {
    const { tenantId, projectId, subprojectId, csvData } = req.body;
    
    logger.info('🔍 DQA anomaly detection request received', {
      tenantId,
      projectId,
      subprojectId,
      dataRows: csvData?.length || 0
    });
    
    let dataToProcess = csvData;
    
    if (!dataToProcess || !Array.isArray(dataToProcess) || dataToProcess.length === 0) {
      if (tenantId && projectId && subprojectId) {
        try {
          const cached = await s3Service.getCachedVisualizationData(tenantId, projectId, subprojectId);
          if (cached && cached.data) dataToProcess = cached.data;
        } catch (e) {}
      }
    }

    if (!dataToProcess || dataToProcess.length === 0) {
      return res.status(400).json({ success: false, error: 'CSV data is required' });
    }
    
    const dataHash = generateDataHash(dataToProcess);
    
    // Check DB cache
    if (dataHash) {
      const cacheResult = await pool.query(
        'SELECT results, created_at FROM dqa_results WHERE data_hash = $1 AND subproject_id = $2 ORDER BY created_at DESC LIMIT 1',
        [dataHash, subprojectId]
      );
      
      if (cacheResult.rows.length > 0) {
        const cachedEntry = cacheResult.rows[0];
        const age = Math.round((Date.now() - new Date(cachedEntry.created_at).getTime()) / 1000);
        
        if (age < 15 * 60) { // 15 mins
          logger.info(`💨 Using DB-cached DQA results (age: ${age}s)`);
          return res.status(200).json({
            success: true,
            message: 'Anomaly detection completed (from DB cache)',
            data: { ...cachedEntry.results, fromCache: true, cacheAge: age }
          });
        }
      }
    }
    
    logger.info('🔄 Cache miss - running DQA anomaly detection');
    const result = await runAnomalyDetection(dataToProcess);
    
    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Detection failed' });
    }
    
    // Save to DB cache
    if (dataHash) {
      await pool.query(
        'INSERT INTO dqa_results (subproject_id, project_id, tenant_id, data_hash, results) VALUES ($1, $2, $3, $4, $5)',
        [subprojectId, projectId, tenantId, dataHash, JSON.stringify(result)]
      );
    }
    
    return res.status(200).json({
      success: true,
      message: 'Anomaly detection completed successfully',
      data: { ...result, fromCache: false }
    });
    
  } catch (error) {
    logger.error('❌ DQA anomaly detection failed:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const checkHealth = async (req, res) => {
  try {
    const isHealthy = await checkDQAServiceHealth();
    return res.status(200).json({ success: true, healthy: isHealthy });
  } catch (error) {
    return res.status(500).json({ success: false, healthy: false, error: error.message });
  }
};

export const getStatistics = async (req, res) => {
  try {
    const stats = await getDQAStatistics();
    return res.status(200).json({ success: true, data: stats });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const getCacheStats = async (req, res) => {
  try {
    const result = await pool.query('SELECT count(*) FROM dqa_results');
    return res.status(200).json({ success: true, data: { totalEntries: parseInt(result.rows[0].count) } });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const clearCache = async (req, res) => {
  try {
    await pool.query('DELETE FROM dqa_results');
    return res.status(200).json({ success: true, message: 'DB Cache cleared' });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export default { detectAnomalies, checkHealth, getStatistics, getCacheStats, clearCache };

