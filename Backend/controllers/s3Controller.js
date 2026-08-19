import s3Service from '../service/s3Service.js';
import logger from '../logger.js';

class S3Controller {
  validateDate(dateString) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(dateString)) {
      throw new Error('Invalid date format. Use YYYY-MM-DD');
    }
    const date = new Date(dateString);
    if (isNaN(date.getTime())) {
      throw new Error('Invalid date value');
    }
    return date;
  }

  validateDateRange(startDate, endDate) {
    if (!startDate || !endDate) {
      throw new Error('Both startDate and endDate are required (YYYY-MM-DD)');
    }

    const start = this.validateDate(startDate);
    const end = this.validateDate(endDate);

    if (start > end) {
      throw new Error('startDate cannot be after endDate');
    }

    return { start, end };
  }

  validateTenantAndProject(tenantId, projectId) {
    if (!tenantId || !projectId) {
      throw new Error('tenantId and projectId are required');
    }
    return { tenantId, projectId };
  }

  /**
   * GET /api/s3/:tenantId/:projectId/sync?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
   * Fetches data from S3, syncs to database, and returns all data for the date range
   */
    async fetchAndSyncData(req, res) {
      try {
        const { tenantId, projectId } = req.params;
        const { startDate, endDate } = req.query;
        let subprojectId = req.query.subproject_id || req.query.subprojectId;

        // ✅ SANITIZATION: Handle "null" or "undefined" strings from frontend
        if (subprojectId === 'null' || subprojectId === 'undefined' || !subprojectId) {
          subprojectId = null;
        }

      this.validateTenantAndProject(tenantId, projectId);
      const { start, end } = this.validateDateRange(startDate, endDate);

      logger.info(`[Controller] Sync request for tenant=${tenantId}, project=${projectId}, subproject=${subprojectId}, dates=${startDate} to ${endDate}`);

      const syncResult = await s3Service.syncS3ToDatabase(start, end, tenantId, projectId);

      const dataResult = await s3Service.getDataByDateRange(start, end, tenantId, projectId);
      const Data = dataResult.rows || dataResult;

      // 🔥 CRITICAL: Cache this data for Visualization!
      if (subprojectId && Data && Data.length > 0) {
        logger.info(`💾 Caching ${Data.length} records for visualization (tenant=${tenantId}, project=${projectId}, subproject=${subprojectId})`);
        await s3Service.cacheVisualizationData(tenantId, projectId, subprojectId, startDate, endDate, Data);
        logger.info(`✅ Cache updated! Dates: ${startDate} to ${endDate}, Records: ${Data.length}`);
      } else {
        logger.warn(`⚠️  NOT caching - subprojectId=${subprojectId}, Data.length=${Data?.length}`);
      }

      const message = syncResult.newFilesProcessed > 0
        ? `${syncResult.newFilesProcessed} new file(s) processed (${syncResult.totalRowsSynced} rows synced)`
        : 'Data retrieved from database (already synced)';

      return res.status(200).json({
        message,
        Data: dataResult,
      });
    } catch (error) {
      logger.error(`[Controller] fetchAndSyncData error: ${error.message}`);
      return res.status(error.message.includes('Invalid') || error.message.includes('required') ? 400 : 500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/s3/:tenantId/:projectId/data?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
   * Retrieves data from database only (no S3 sync)
   */
  async getData(req, res) {
    try {
      const { tenantId, projectId } = req.params;
      const { startDate, endDate } = req.query;
      this.validateTenantAndProject(tenantId, projectId);
      const { start, end } = this.validateDateRange(startDate, endDate);

      logger.info(`[Controller] Get data request for tenant=${tenantId}, project=${projectId}, dates=${startDate} to ${endDate}`);

      const data = await s3Service.getDataByDateRange(start, end, tenantId, projectId);

      return res.status(200).json({
        success: true,
        message: 'Data retrieved successfully',
        data,
      });
    } catch (error) {
      logger.error(`[Controller] getData error: ${error.message}`);
      return res.status(error.message.includes('Invalid') || error.message.includes('required') ? 400 : 500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/s3/:projectId/calculation-data?subproject_id=XXX
   * Gets S3 data in wide format for dynamic parameter calculation
   */
    async getCalculationData(req, res) {
      try {
        const { projectId } = req.params;
        let { subproject_id, start_date, end_date } = req.query;

        // ✅ SANITIZATION: Handle "null" or "undefined" strings from frontend
        if (subproject_id === 'null' || subproject_id === 'undefined' || !subproject_id) {
          subproject_id = null;
        }

        logger.info(`[Controller] Get calculation data for project=${projectId}, subproject=${subproject_id}`);

      const data = await s3Service.getDataForCalculation(projectId, subproject_id, start_date, end_date);

      return res.status(200).json(data);
    } catch (error) {
      logger.error(`[Controller] getCalculationData error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }


  /**
   * PUT /api/s3/data
   * Updates existing records in the database
   * Body: { updates: [{ file_key, Datetime, ...fields }] }
   */
  async updateData(req, res) {
    try {
      const { updates } = req.body;

      if (!Array.isArray(updates) || updates.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Request body must contain a non-empty "updates" array',
        });
      }

      logger.info(`[Controller] Update request for ${updates.length} records`);

      const results = await s3Service.updateRecords(updates);
      const updatedCount = results.filter(r => r.status === 'updated').length;

      return res.status(200).json({
        success: true,
        message: `${updatedCount} record(s) updated successfully`,
        updated_count: updatedCount,
        results,
      });
    } catch (error) {
      logger.error(`[Controller] updateData error: ${error.message}`);
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/s3/years
   * Lists available years in S3
   */
  async getYears(req, res) {
    try {
      logger.info('[Controller] Get years request');
      const years = await s3Service.getYears();
      return res.status(200).json({
        success: true,
        data: years,
      });
    } catch (error) {
      logger.error(`[Controller] getYears error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/s3/years/:year/months
   * Lists available months for a year
   */
  async getMonths(req, res) {
    try {
      const { year } = req.params;
      logger.info(`[Controller] Get months request for year=${year}`);
      const months = await s3Service.getMonths(year);
      return res.status(200).json({
        success: true,
        data: months,
      });
    } catch (error) {
      logger.error(`[Controller] getMonths error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/s3/years/:year/months/:month/days
   * Lists available days for a year and month
   */
  async getDays(req, res) {
    try {
      const { year, month } = req.params;
      logger.info(`[Controller] Get days request for year=${year}, month=${month}`);
      const days = await s3Service.getDays(year, month);
      return res.status(200).json({
        success: true,
        data: days,
      });
    } catch (error) {
      logger.error(`[Controller] getDays error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/s3/years/:year/months/:month/files
   * Lists CSV files for a year and month
   */
  async getFilesByYearMonth(req, res) {
    try {
      const { year, month } = req.params;
      logger.info(`[Controller] Get files request for year=${year}, month=${month}`);
      const files = await s3Service.getFilesByYearMonth(year, month);
      return res.status(200).json({
        success: true,
        data: files,
      });
    } catch (error) {
      logger.error(`[Controller] getFilesByYearMonth error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/s3/years/:year/months/:month/days/:day/files
   * Lists CSV files for a specific date
   */
  async getFilesByYearMonthDay(req, res) {
    try {
      const { year, month, day } = req.params;
      logger.info(`[Controller] Get files request for year=${year}, month=${month}, day=${day}`);
      const files = await s3Service.getFilesByYearMonthDay(year, month, day);
      return res.status(200).json({
        success: true,
        data: files,
      });
    } catch (error) {
      logger.error(`[Controller] getFilesByYearMonthDay error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }
}

export default new S3Controller();