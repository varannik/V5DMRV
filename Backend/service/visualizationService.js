import pgPool from '../config/db.js';
import logger from '../logger.js';
import s3Service from './s3Service.js';

class VisualizationService {
  // ✅ Helper to filter rows by date range (handles both YYYY-MM-DD input and DD/MM/YYYY data format)
  filterRowsByDateRange(rows, startDate, endDate) {
    if (!startDate || !endDate) return rows;
    
    // Parse input dates (YYYY-MM-DD HH:MM:SS format from controller)
    const start = new Date(startDate);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999); // Include full end date
    
    logger.info(`🔍 Filtering ${rows.length} rows by date range: ${startDate} to ${endDate}`);
    logger.info(`🔍 Parsed start date: ${start.toISOString()}, end date: ${end.toISOString()}`);
    
    const filtered = rows.filter((row, index) => {
      const timestamp = row.Datetime || row.datetime;
      if (!timestamp) {
        if (index === 0) logger.warn(`⚠️ Row ${index} has no timestamp`);
        return false;
      }
      
      // Log first row's timestamp for debugging
      if (index === 0) {
        logger.info(`📅 Sample timestamp from data: "${timestamp}"`);
      }
      
      let rowDate;
      const timestampStr = String(timestamp).trim();
      
      // Try to detect format and parse accordingly
      if (timestampStr.includes('/')) {
        // DD/MM/YYYY format (e.g., "01/09/2025 00:00:00" or "01/09/2025")
        const parts = timestampStr.split(/[\s/]/);
        if (parts.length >= 3) {
          const day = parseInt(parts[0], 10);
          const month = parseInt(parts[1], 10) - 1; // Month is 0-indexed
          const year = parseInt(parts[2], 10);
          rowDate = new Date(year, month, day);
        }
      } else if (timestampStr.includes('-')) {
        // YYYY-MM-DD format (e.g., "2025-09-01" or "2025-09-01 00:00:00")
        rowDate = new Date(timestampStr);
      } else {
        // Try to parse as-is
        rowDate = new Date(timestampStr);
      }
      
      if (!rowDate || isNaN(rowDate.getTime())) {
        if (index === 0) logger.warn(`⚠️ Could not parse timestamp: "${timestamp}"`);
        return false;
      }
      
      const isInRange = rowDate >= start && rowDate <= end;
      
      // Log first matching and first non-matching row for debugging
      if (index < 5) {
        logger.info(`📊 Row ${index}: ${timestampStr} -> ${rowDate.toISOString()} -> ${isInRange ? 'MATCH' : 'NO MATCH'}`);
      }
      
      return isInRange;
    });
    
    logger.info(`✅ Filtered to ${filtered.length} rows within date range (from ${rows.length} total)`);
    return filtered;
  }

  processFlowMetrics(rows) {
    const co2Flowrate = [];
    const waterFlowrate = [];
    const liquidTracer = [];
    const energy = [];
    const co2Purity = [];

    rows.forEach(row => {
      const timestamp = row.Datetime || row.datetime;
      co2Flowrate.push({ timestamp, value: parseFloat(row['CO2 Flowrate (kg/hr)'] || row.co2_flowrate_kg_hr) || 0 });
      waterFlowrate.push({ timestamp, value: parseFloat(row['Water flowrate (m3/hr)'] || row.water_flowrate_m3_hr) || 0 });
      liquidTracer.push({ timestamp, value: parseFloat(row['Liquid Tracer flowrate(L/hr)'] || row.liquid_tracer_flowrate_l_hr) || 0 });
      energy.push({ timestamp, value: parseFloat(row['Total Energy (KWh)'] || row.total_energy_kwh) || 0 });
      co2Purity.push({ timestamp, value: parseFloat(row['CO2_Purity_percentage'] || row.co2_purity_percentage) || 0 });
    });

    return { co2Flowrate, waterFlowrate, liquidTracer, energy, co2Purity };
  }

  processPressureMetrics(rows) {
    const injectionPressure = [];
    const tubingPressure = [];
    const annulusPressure = [];
    let totalInjectionPressure = 0, totalTubingPressure = 0, totalAnnulusPressure = 0;
    let injectionCount = 0, tubingCount = 0, annulusCount = 0;

    rows.forEach(row => {
      const injectionValue = parseFloat(row['Injection Pressure (bar)'] || row.injection_pressure_bar);
      const tubingValue = parseFloat(row['HASA-4 Tubing Pressure (bar)'] || row.hasa4_tubing_pressure_bar);
      const annulusValue = parseFloat(row['HASA-4 Annulus Pressure (bar)'] || row.hasa4_annulus_pressure_bar);
      const timestamp = row.Datetime || row.datetime;

      if (!isNaN(injectionValue) && injectionValue !== 0) {
        injectionPressure.push({ timestamp, value: injectionValue });
        totalInjectionPressure += injectionValue;
        injectionCount++;
      }
      if (!isNaN(tubingValue) && tubingValue !== 0) {
        tubingPressure.push({ timestamp, value: tubingValue });
        totalTubingPressure += tubingValue;
        tubingCount++;
      }
      if (!isNaN(annulusValue) && annulusValue !== 0) {
        annulusPressure.push({ timestamp, value: annulusValue });
        totalAnnulusPressure += annulusValue;
        annulusCount++;
      }
    });

    return {
      injectionPressure: { data: injectionPressure, average: injectionCount > 0 ? (totalInjectionPressure / injectionCount).toFixed(2) : 0 },
      tubingPressure: { data: tubingPressure, average: tubingCount > 0 ? (totalTubingPressure / tubingCount).toFixed(2) : 0 },
      annulusPressure: { data: annulusPressure, average: annulusCount > 0 ? (totalAnnulusPressure / annulusCount).toFixed(2) : 0 }
    };
  }

  async getAllFlowMetrics(tenantId, projectId, startDate, endDate, subprojectId = null) {
    // ✅ PRIORITY 1: Use cached visualization data (from Data Mapping fetch)
    if (subprojectId) {
      try {
        const cached = await s3Service.getCachedVisualizationData(tenantId, projectId, subprojectId);
        if (cached && cached.data) {
          logger.info(`✅ Using ${cached.record_count} CACHED records for flow metrics (cached dates: ${cached.start_date} to ${cached.end_date})`);
          let data = typeof cached.data === 'string' ? JSON.parse(cached.data) : cached.data;
          
          // ✅ CRITICAL: Filter cached data by the REQUESTED date range (not cached range)
          data = this.filterRowsByDateRange(data, startDate, endDate);
          logger.info(`📊 After filtering: ${data.length} records match requested range ${startDate} to ${endDate}`);
          
          return this.processFlowMetrics(data);
        } else {
          logger.warn(`⚠️ Cache exists but has no data for subproject ${subprojectId}`);
        }
      } catch (error) {
        logger.warn(`⚠️ Cache lookup failed: ${error.message}`);
      }
    }
    
    // ✅ PRIORITY 2: Query DB with date filtering as fallback
    logger.info(`📊 No cache found, querying DB with date filter: ${startDate} to ${endDate}`);
    const client = await pgPool.connect();
    try {
      const query = `
        SELECT * FROM s3_data 
        WHERE tenant_id = $1 
          AND project_id = $2 
          AND datetime >= $3 
          AND datetime <= $4
        ORDER BY datetime ASC
      `;
      const result = await client.query(query, [tenantId, projectId, startDate, endDate]);
      logger.info(`✅ Retrieved ${result.rows.length} flow records from DB for date range: ${startDate} to ${endDate}`);
      
      if (result.rows.length === 0) {
        logger.warn(`⚠️ No data found in s3_data table for ${startDate} to ${endDate}. Please fetch data first in Data Mapping.`);
      }
      
      return this.processFlowMetrics(result.rows);
    } finally {
      client.release();
    }
  }

  async getAllPressureMetrics(tenantId, projectId, startDate, endDate, subprojectId = null) {
    // ✅ PRIORITY 1: Use cached visualization data (from Data Mapping fetch)
    if (subprojectId) {
      try {
        const cached = await s3Service.getCachedVisualizationData(tenantId, projectId, subprojectId);
        if (cached && cached.data) {
          logger.info(`✅ Using ${cached.record_count} CACHED records for pressure metrics (cached dates: ${cached.start_date} to ${cached.end_date})`);
          let data = typeof cached.data === 'string' ? JSON.parse(cached.data) : cached.data;
          
          // ✅ CRITICAL: Filter cached data by the REQUESTED date range (not cached range)
          data = this.filterRowsByDateRange(data, startDate, endDate);
          logger.info(`📊 After filtering: ${data.length} records match requested range ${startDate} to ${endDate}`);
          
          return this.processPressureMetrics(data);
        } else {
          logger.warn(`⚠️ Cache exists but has no data for subproject ${subprojectId}`);
        }
      } catch (error) {
        logger.warn(`⚠️ Cache lookup failed: ${error.message}`);
      }
    }
    
    // ✅ PRIORITY 2: Query DB with date filtering as fallback
    logger.info(`📊 No cache found, querying DB with date filter: ${startDate} to ${endDate}`);
    const client = await pgPool.connect();
    try {
      const query = `
        SELECT * FROM s3_data 
        WHERE tenant_id = $1 
          AND project_id = $2 
          AND datetime >= $3 
          AND datetime <= $4
        ORDER BY datetime ASC
      `;
      const result = await client.query(query, [tenantId, projectId, startDate, endDate]);
      logger.info(`✅ Retrieved ${result.rows.length} pressure records from DB for date range: ${startDate} to ${endDate}`);
      
      if (result.rows.length === 0) {
        logger.warn(`⚠️ No data found in s3_data table for ${startDate} to ${endDate}. Please fetch data first in Data Mapping.`);
      }
      
      return this.processPressureMetrics(result.rows);
    } finally {
      client.release();
    }
  }

  async getRecordStatistics(tenantId, projectId, startDate, endDate, subprojectId = null) {
    if (subprojectId) {
      try {
        const cached = await s3Service.getCachedVisualizationData(tenantId, projectId, subprojectId);
        if (cached && cached.data) {
          logger.info(`✅ Using ${cached.record_count} CACHED records for statistics`);
          return { totalRecords: cached.record_count, processedRecords: cached.record_count, startDate: cached.start_date, endDate: cached.end_date };
        }
      } catch (error) {
        logger.warn(`Cache failed: ${error.message}`);
      }
    }
    
    logger.info(`⚠️  No cache, querying DB...`);
    const client = await pgPool.connect();
    try {
      const result = await client.query('SELECT COUNT(*) as total FROM s3_data WHERE tenant_id = $1 AND project_id = $2', [tenantId, projectId]);
      const count = parseInt(result.rows[0].total);
      logger.info(`[Service] getRecordStatistics: Found ${count} records from DB`);
      return { totalRecords: count, processedRecords: count };
    } finally {
      client.release();
    }
  }
}

export default new VisualizationService();
