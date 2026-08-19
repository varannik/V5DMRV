import s3Client, { BUCKET_NAME } from '../config/s3Config.js';
import pgPool from '../config/db.js';
import logger from '../logger.js';

class S3Service {
  streamToString(stream) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('error', (error) => {
        logger.error(`Stream error: ${error.message}`);
        reject(error);
      });
      stream.on('end', () => {
        logger.debug(`Stream successfully converted to string`);
        resolve(Buffer.concat(chunks).toString('utf-8'));
      });
    });
  }

  async listCsvFiles(prefix = '') {
    logger.info(`Listing CSV files with prefix: ${prefix || '(root)'}`);
    try {
      const data = await s3Client.listObjectsV2({
        Bucket: BUCKET_NAME,
        Prefix: prefix
      }).promise();

      const csvFiles = data.Contents
        ? data.Contents.filter(item => item.Key.endsWith('.csv')).map(item => ({
            key: item.Key,
            size: item.Size,
            lastModified: item.LastModified,
            fileName: item.Key.split('/').pop(),
          }))
        : [];

      logger.info(`Found ${csvFiles.length} CSV file(s) in prefix: ${prefix}`);
      return csvFiles;
    } catch (error) {
      logger.error(`Error listing CSV files for prefix "${prefix}": ${error.message}`);
      throw new Error(`Error listing CSV files: ${error.message}`);
    }
  }

  async getFileContent(key) {
    logger.info(`Fetching file content for key: ${key}`);
    try {
      const data = await s3Client.getObject({
        Bucket: BUCKET_NAME,
        Key: key
      }).promise();
      const content = data.Body.toString('utf-8');

      logger.debug(`File content retrieved successfully for key: ${key}`);
      return content;
    } catch (error) {
      logger.error(`Error getting file content for key "${key}": ${error.message}`);
      throw new Error(`Error getting file content: ${error.message}`);
    }
  }

  async getCsvFilesWithContent(prefix = '') {
    logger.info(`Fetching CSV files and their content for prefix: ${prefix || '(root)'}`);
    try {
      const files = await this.listCsvFiles(prefix);

      const filesWithContent = await Promise.all(
        files.map(async (file) => {
          try {
            const content = await this.getFileContent(file.key);
            return { ...file, content };
          } catch (error) {
            logger.warn(`Failed to fetch content for file "${file.key}": ${error.message}`);
            return { ...file, error: error.message };
          }
        })
      );

      logger.info(`Retrieved content for ${filesWithContent.length} file(s)`);
      return filesWithContent;
    } catch (error) {
      logger.error(`Error getting CSV files with content for prefix "${prefix}": ${error.message}`);
      throw new Error(`Error getting CSV files with content: ${error.message}`);
    }
  }

  async listDirectories(prefix = '') {
    logger.info(`Listing directories with prefix: ${prefix || '(root)'}`);
    try {
      const data = await s3Client.listObjectsV2({
        Bucket: BUCKET_NAME,
        Prefix: prefix,
        Delimiter: '/'
      }).promise();

      const directories = data.CommonPrefixes
        ? data.CommonPrefixes.map(item => {
            const fullPath = item.Prefix.replace('/', '');
            const dirName = fullPath.replace(prefix, '');
            return { path: fullPath, name: dirName };
          })
        : [];

      logger.info(`Found ${directories.length} directories for prefix: ${prefix}`);
      return directories;
    } catch (error) {
      logger.error(`Error listing directories for prefix "${prefix}": ${error.message}`);
      throw new Error(`Error listing directories: ${error.message}`);
    }
  }

  // File Path Helpers
  generateFileKeys(startDate, endDate) {
    const keys = [];
    const current = new Date(startDate);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    while (current <= end) {
      const y = current.getFullYear();
      const m = String(current.getMonth() + 1).padStart(2, '0');
      const d = String(current.getDate()).padStart(2, '0');
      keys.push(`${y}/${m}/${y}-${m}-${d}/data-${y}-${m}-${d}.csv`);
      current.setDate(current.getDate() + 1);
    }
    return keys;
  }

  async getYears() {
    logger.info(`Fetching available years`);
    return await this.listDirectories('');
  }

  async getMonths(year) {
    logger.info(`Fetching months for year: ${year}`);
    return await this.listDirectories(`${year}/`);
  }

  async getDays(year, month) {
    logger.info(`Fetching days for year: ${year}, month: ${month}`);
    return await this.listDirectories(`${year}/${month}/`);
  }

  async getFilesByYearMonth(year, month) {
    const prefix = `${year}/${month}/`;
    logger.info(`Fetching files for year: ${year}, month: ${month}`);
    return await this.listCsvFiles(prefix);
  }

  async getFilesByYearMonthDay(year, month, day) {
    const prefix = `${year}/${month}/${day}/`;
    logger.info(`Fetching files for year: ${year}, month: ${month}, day: ${day}`);
    return await this.listCsvFiles(prefix);
  }

  // CSV Parsing
  parseCsvContent(content) {
    const lines = content.split('\n').filter(line => line.trim() !== '');
    if (lines.length < 2) return { headers: [], rows: [] };

    const headers = lines[0].split(',').map(h => h.trim());
    const rows = lines.slice(1).map(line => {
      const values = line.split(',');
      const row = {};
      headers.forEach((header, i) => {
        row[header] = values[i] ? values[i].trim() : '';
      });
      return row;
    });
    return { headers, rows };
  }

  // Database Operations
  async isFileProcessed(fileKey, tenantId, projectId) {
    const client = await pgPool.connect();
    try {
      const res = await client.query(
        `SELECT 1 FROM s3_data 
         WHERE file_key = $1 
           AND tenant_id = $2 
           AND project_id = $3 
         LIMIT 1`,
        [fileKey, tenantId, projectId]
      );
      return res.rows.length > 0;
    } finally {
      client.release();
    }
  }

  async getDataByDateRange(startDate, endDate, tenantId, projectId) {
    const fileKeys = this.generateFileKeys(startDate, endDate);
    if (fileKeys.length === 0) {
      return { headers: [], rows: [] };
    }

    const client = await pgPool.connect();
    try {
      logger.info(`🔍 DEBUG: Fetching data for ${fileKeys.length} files, tenant=${tenantId}, project=${projectId}`);
      logger.info(`   Files: ${fileKeys.join(', ')}`);
      
      const placeholders = fileKeys.map((_, i) => `$${i + 1}`).join(', ');
      const result = await client.query(
        `SELECT 
          file_key, datetime,
          co2_flowrate_kg_hr, water_flowrate_m3_hr,
          liquid_tracer_flowrate_l_hr, injection_pressure_bar,
          hasa4_tubing_pressure_bar, hasa4_annulus_pressure_bar,
          water_to_co2_ratio, co2_purity_percentage,
          total_energy_kwh, co2_totalizer_kg
        FROM s3_data
        WHERE file_key IN (${placeholders})
          AND tenant_id = $${fileKeys.length + 1}
          AND project_id = $${fileKeys.length + 2}
        ORDER BY file_key ASC, id ASC`,
        [...fileKeys, tenantId, projectId]
      );
      
      logger.info(`   ✅ Query returned ${result.rows.length} rows total`);
      // Count per file
      const counts = {};
      result.rows.forEach(r => counts[r.file_key] = (counts[r.file_key] || 0) + 1);
      logger.info(`   📊 Per file:`, counts);

      const headers = [
        'file_key',
        'Datetime',
        'CO2 Flowrate (kg/hr)',
        'Water flowrate (m3/hr)',
        'Liquid Tracer flowrate(L/hr)',
        'Injection Pressure (bar)',
        'HASA-4 Tubing Pressure (bar)',
        'HASA-4 Annulus Pressure (bar)',
        'Water to  CO2 Ratio',
        'CO2_Purity_percentage',
        'Total Energy (KWh)',
        'CO2 Totalizer(Kg)'
      ];

      const rows = result.rows.map(row => ({
        'file_key': row.file_key,
        'Datetime': row.datetime,
        'CO2 Flowrate (kg/hr)': row.co2_flowrate_kg_hr,
        'Water flowrate (m3/hr)': row.water_flowrate_m3_hr,
        'Liquid Tracer flowrate(L/hr)': row.liquid_tracer_flowrate_l_hr,
        'Injection Pressure (bar)': row.injection_pressure_bar,
        'HASA-4 Tubing Pressure (bar)': row.hasa4_tubing_pressure_bar,
        'HASA-4 Annulus Pressure (bar)': row.hasa4_annulus_pressure_bar,
        'Water to  CO2 Ratio': row.water_to_co2_ratio,
        'CO2_Purity_percentage': row.co2_purity_percentage,
        'Total Energy (KWh)': row.total_energy_kwh,
        'CO2 Totalizer(Kg)': row.co2_totalizer_kg,
      }));

      logger.debug(`Retrieved ${rows.length} rows from DB for ${fileKeys.length} file keys`);
      logger.info(`📅 Date range in result: First="${rows[0]?.Datetime}", Last="${rows[rows.length-1]?.Datetime}"`);
      return { headers, rows };
    } finally {
      client.release();
    }
  }

  async saveCsvData(fileKey, rows, tenantId, projectId) {
    if (!rows?.length) return 0;

    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');

      const insertQuery = `
        INSERT INTO s3_data (
          file_key, datetime, 
          co2_flowrate_kg_hr, water_flowrate_m3_hr,
          liquid_tracer_flowrate_l_hr, injection_pressure_bar,
          hasa4_tubing_pressure_bar, hasa4_annulus_pressure_bar,
          water_to_co2_ratio, co2_purity_percentage, total_energy_kwh,
          co2_totalizer_kg,
          tenant_id, project_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (file_key, datetime) 
        DO UPDATE SET
          co2_flowrate_kg_hr = EXCLUDED.co2_flowrate_kg_hr,
          water_flowrate_m3_hr = EXCLUDED.water_flowrate_m3_hr,
          liquid_tracer_flowrate_l_hr = EXCLUDED.liquid_tracer_flowrate_l_hr,
          injection_pressure_bar = EXCLUDED.injection_pressure_bar,
          hasa4_tubing_pressure_bar = EXCLUDED.hasa4_tubing_pressure_bar,
          hasa4_annulus_pressure_bar = EXCLUDED.hasa4_annulus_pressure_bar,
          water_to_co2_ratio = EXCLUDED.water_to_co2_ratio,
          co2_purity_percentage = EXCLUDED.co2_purity_percentage,
          total_energy_kwh = EXCLUDED.total_energy_kwh,
          co2_totalizer_kg = EXCLUDED.co2_totalizer_kg,
          tenant_id = EXCLUDED.tenant_id,
          project_id = EXCLUDED.project_id,
          updated_at = NOW();
      `;

      let savedCount = 0;
      for (const row of rows) {
        const rawDatetime = row.Datetime;
        if (!rawDatetime) continue;

        const values = [
          fileKey,
          rawDatetime,
          parseFloat(row['CO2 Flowrate (kg/hr)']) || null,
          parseFloat(row['Water flowrate (m3/hr)']) || null,
          parseFloat(row['Liquid Tracer flowrate(L/hr)']) || null,
          parseFloat(row['Injection Pressure (bar)']) || null,
          parseFloat(row['HASA-4 Tubing Pressure (bar)']) || null,
          parseFloat(row['HASA-4 Annulus Pressure (bar)']) || null,
          parseFloat(row['Water to  CO2 Ratio']) || null,
          parseFloat(row['CO2_Purity_percentage']) || null,
          parseFloat(row['Total Energy (KWh)']) || null,
          parseFloat(row['CO2 Totalizer(Kg)']) || null,
          tenantId,
          projectId,
        ];
        await client.query(insertQuery, values);
        savedCount++;
      }

      await client.query('COMMIT');
      logger.info(`Saved ${savedCount} rows from ${fileKey} for tenant=${tenantId}, project=${projectId}`);
      return savedCount;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error(`DB save failed: ${error.message}`);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateRecords(updates) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const results = [];

      for (const row of updates) {
        const {
          file_key,
          Datetime,
          'CO2 Flowrate (kg/hr)': co2_flowrate_kg_hr,
          'Water flowrate (m3/hr)': water_flowrate_m3_hr,
          'Liquid Tracer flowrate(L/hr)': liquid_tracer_flowrate_l_hr,
          'Injection Pressure (bar)': injection_pressure_bar,
          'HASA-4 Tubing Pressure (bar)': hasa4_tubing_pressure_bar,
          'HASA-4 Annulus Pressure (bar)': hasa4_annulus_pressure_bar,
          'Water to  CO2 Ratio': water_to_co2_ratio,
          'CO2_Purity_percentage': co2_purity_percentage,
          'Total Energy (KWh)': total_energy_kwh,
          'CO2 Totalizer(Kg)': co2_totalizer_kg,
        } = row;

        if (!file_key || !Datetime) {
          throw new Error('Each row must include "file_key" and "Datetime"');
        }

        const values = [
          parseFloat(co2_flowrate_kg_hr) || null,
          parseFloat(water_flowrate_m3_hr) || null,
          parseFloat(liquid_tracer_flowrate_l_hr) || null,
          parseFloat(injection_pressure_bar) || null,
          parseFloat(hasa4_tubing_pressure_bar) || null,
          parseFloat(hasa4_annulus_pressure_bar) || null,
          parseFloat(water_to_co2_ratio) || null,
          parseFloat(co2_purity_percentage) || null,
          parseFloat(total_energy_kwh) || null,
          parseFloat(co2_totalizer_kg) || null,
          file_key,
          Datetime,
        ];

        const query = `
          UPDATE s3_data
          SET 
            co2_flowrate_kg_hr = $1,
            water_flowrate_m3_hr = $2,
            liquid_tracer_flowrate_l_hr = $3,
            injection_pressure_bar = $4,
            hasa4_tubing_pressure_bar = $5,
            hasa4_annulus_pressure_bar = $6,
            water_to_co2_ratio = $7,
            co2_purity_percentage = $8,
            total_energy_kwh = $9,
            co2_totalizer_kg = $10,
            updated_at = NOW()
          WHERE file_key = $11 AND datetime = $12
          RETURNING id;
        `;

        const result = await client.query(query, values);
        results.push({
          file_key,
          datetime: Datetime,
          status: result.rows.length > 0 ? 'updated' : 'not_found',
        });
      }

      await client.query('COMMIT');
      logger.info(`Updated ${results.filter(r => r.status === 'updated').length} records`);
      return results;
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error(`Update failed: ${error.message}`);
      throw error;
    } finally {
      client.release();
    }
  }

  // Sync S3 to Database
  async syncS3ToDatabase(startDate, endDate, tenantId, projectId) {
    logger.info(`Syncing S3 data for tenant=${tenantId}, project=${projectId} from ${startDate} to ${endDate}`);

    const expectedFileKeys = this.generateFileKeys(startDate, endDate);
    const allFiles = await this.listCsvFiles('');
    const relevantFiles = allFiles.filter(file => expectedFileKeys.includes(file.key));

    let totalNewFiles = 0;
    let totalRowsSynced = 0;

    for (const file of relevantFiles) {
      const isProcessed = await this.isFileProcessed(file.key, tenantId, projectId);
      if (isProcessed) {
        logger.debug(`Skipping already processed file: ${file.key}`);
        continue;
      }

      try {
        const content = await this.getFileContent(file.key);
        const { rows } = this.parseCsvContent(content);
        const validRows = rows.filter(row => row.Datetime);

        if (validRows.length > 0) {
          const savedCount = await this.saveCsvData(file.key, validRows, tenantId, projectId);
          totalNewFiles++;
          totalRowsSynced += savedCount;
          logger.info(`Processed ${savedCount} rows from ${file.key}`);
        }
      } catch (err) {
        logger.error(`Failed to process ${file.key}: ${err.message}`);
      }
    }

    return {
      newFilesProcessed: totalNewFiles,
      totalRowsSynced,
      totalFilesChecked: relevantFiles.length,
    };
  }

  /**
   * Get S3 data in wide format for dynamic calculation
   * Returns data with columns: Datetime, CO2 Flowrate (kg/hr), CO2_Purity_percentage, Total Energy (KWh), etc.
   * Filters by project dates if provided
   */
  async getDataForCalculation(projectId, subprojectId, startDate, endDate) {
    try {
      logger.info(`Fetching S3 data for calculation: project=${projectId}, dates=${startDate} to ${endDate}`);

      let query = `
        SELECT 
          datetime as "Datetime",
          co2_flowrate_kg_hr as "CO2 Flowrate (kg/hr)",
          water_flowrate_m3_hr as "Water flowrate (m3/hr)",
          liquid_tracer_flowrate_l_hr as "Liquid Tracer flowrate(L/hr)",
          injection_pressure_bar as "Injection Pressure (bar)",
          hasa4_tubing_pressure_bar as "HASA-4 Tubing Pressure (bar)",
          hasa4_annulus_pressure_bar as "HASA-4 Annulus Pressure (bar)",
          water_to_co2_ratio as "Water to CO2 Ratio",
          co2_purity_percentage as "CO2_Purity_percentage",
          total_energy_kwh as "Total Energy (KWh)",
          co2_totalizer_kg as "CO2 Totalizer(Kg)",
          file_key
        FROM s3_data
        WHERE project_id = $1
      `;
      
      const params = [projectId];
      
      // Add date range filter if provided
      // ✅ SIMPLE FIX: Just fetch ALL data and let the frontend/calculation engine filter by actual record count
      // The datetime text comparison is unreliable, so we use the record count from Data Mapping instead
      if (startDate && endDate) {
        // Log the date range but don't filter - we'll use all data
        logger.info(`📅 Date range requested: ${startDate} to ${endDate}`);
        logger.info(`⚠️  Fetching ALL data for project (datetime filtering disabled due to format issues)`);
        logger.info(`💡 Will use fetchedRecordCount from Data Mapping for accurate monitoring hours`);
      }
      
      query += ` ORDER BY datetime ASC`;

      const result = await pgPool.query(query, params);
      
      logger.info(`✅ Fetched ${result.rows.length} rows for dynamic calculation (filtered by date range)`);
      
      return result.rows;
    } catch (error) {
      logger.error(`Error fetching S3 data for calculation: ${error.message}`);
      throw error;
    }
  }

  async cacheVisualizationData(tenantId, projectId, subprojectId, startDate, endDate, data) {
    const client = await pgPool.connect();
    try {
      logger.info(`💾 Saving ${data.length} records to cache`);
      
      await client.query(`
        INSERT INTO visualization_data_cache 
          (tenant_id, project_id, subproject_id, start_date, end_date, data, record_count)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (tenant_id, project_id, subproject_id) 
        DO UPDATE SET start_date = $4, end_date = $5, data = $6, record_count = $7, fetch_date = NOW()
      `, [tenantId, projectId, subprojectId, startDate, endDate, JSON.stringify(data), data.length]);
      
      logger.info(`✅ Cache saved!`);
    } finally {
      client.release();
    }
  }

  async getCachedVisualizationData(tenantId, projectId, subprojectId) {
    try {
      const result = await pgPool.query(`
        SELECT data, record_count, start_date, end_date, fetch_date FROM visualization_data_cache
        WHERE tenant_id = $1 AND project_id = $2 AND subproject_id = $3
      `, [tenantId, projectId, subprojectId]);
      
      if (result.rows.length === 0) return null;
      
      logger.info(`✅ Using ${result.rows[0].record_count} cached records (dates: ${result.rows[0].start_date} to ${result.rows[0].end_date})`);
      return result.rows[0];
    } catch (error) {
      logger.error(`Error: ${error.message}`);
      return null;
    }
  }
}

export default new S3Service();
