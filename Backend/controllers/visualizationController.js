import visualizationService from '../service/visualizationService.js';
import logger from '../logger.js';

class VisualizationController {
  // Validation
  validateDateRange(startDate, endDate) {
    if (!startDate || !endDate) {
      throw new Error('Both startDate and endDate are required (YYYY-MM-DD)');
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(startDate) || !dateRegex.test(endDate)) {
      throw new Error('Invalid date format. Use YYYY-MM-DD');
    }

    const startCheck = new Date(startDate);
    const endCheck = new Date(endDate);
    
    if (isNaN(startCheck.getTime()) || isNaN(endCheck.getTime())) {
      throw new Error('Invalid date value');
    }

    if (startCheck > endCheck) {
      throw new Error('startDate cannot be after endDate');
    }

    // Return as strings with time boundaries for text column comparison
    const start = startDate + ' 00:00:00';
    const end = endDate + ' 23:59:59';

    return { start, end };
  }

  /**
   * GET /api/visualization/:tenantId/:projectId/all-flow-metrics
   * Get all flow metrics in a single API call (separated for 5 individual charts)
   */
  async getAllFlowMetrics(req, res) {
    try {
      const { tenantId, projectId } = req.params;
      const { startDate, endDate, subprojectId } = req.query;

      const { start, end } = this.validateDateRange(startDate, endDate);

      logger.info(`[Visualization] All flow metrics request for tenant=${tenantId}, project=${projectId}`);

      const data = await visualizationService.getAllFlowMetrics(
        tenantId,
        projectId,
        start,
        end,
        subprojectId
      );

      return res.status(200).json({
        success: true,
        metrics: {
          co2Flowrate: {
            data: data.co2Flowrate,
          },
          waterFlowrate: {
            data: data.waterFlowrate,
          },
          liquidTracer: {
            data: data.liquidTracer,
          },
          energy: {
            data: data.energy,
          },
          co2Purity: {
            data: data.co2Purity,
          },
        },
      });
    } catch (error) {
      logger.error(`[Visualization] getAllFlowMetrics error: ${error.message}`);
      return res.status(error.message.includes('Invalid') ? 400 : 500).json({
        success: false,
        message: error.message,
      });
    }
  }

   /**
   * GET /api/visualization/:tenantId/:projectId/all-pressure-metrics
   * Get all pressure metrics with totals in a single API call
   */
  async getAllPressureMetrics(req, res) {
  try {
    const { tenantId, projectId } = req.params;
    const { startDate, endDate, subprojectId } = req.query;

    const { start, end } = this.validateDateRange(startDate, endDate);

    logger.info(`[Visualization] All pressure metrics request for tenant=${tenantId}, project=${projectId}`);

    const data = await visualizationService.getAllPressureMetrics(
      tenantId,
      projectId,
      start,
      end,
      subprojectId
    );

    return res.status(200).json({
      success: true,
      metrics: {
        injectionPressure: {
          average: data.injectionPressure.average,
          count: data.injectionPressure.count,
        },
        tubingPressure: {
          average: data.tubingPressure.average,
          count: data.tubingPressure.count,
        },
        annulusPressure: {
          average: data.annulusPressure.average,
          count: data.annulusPressure.count,
        },
      },
    });
  } catch (error) {
    logger.error(`[Visualization] getAllPressureMetrics error: ${error.message}`);
    return res.status(error.message.includes('Invalid') ? 400 : 500).json({
      success: false,
      message: error.message,
    });
  }
}

  /**
   * GET /api/visualization/:tenantId/:projectId/record-statistics
   * Get record statistics including total records, processed records, anomalies, and compliance rate
   */
  async getRecordStatistics(req, res) {
    try {
      const { tenantId, projectId } = req.params;
      const { startDate, endDate, subprojectId } = req.query;

      const { start, end } = this.validateDateRange(startDate, endDate);

      logger.info(`[Visualization] Record statistics request for tenant=${tenantId}, project=${projectId}`);

      const statistics = await visualizationService.getRecordStatistics(
        tenantId,
        projectId,
        start,
        end,
        subprojectId
      );

      return res.status(200).json({
        success: true,
        statistics: {
          totalRecords: statistics.totalRecords,
          processedRecords: statistics.processedRecords,
          anomaliesDetected: statistics.anomaliesDetected,
          complianceRate: statistics.complianceRate,
        },
      });
    } catch (error) {
      logger.error(`[Visualization] getRecordStatistics error: ${error.message}`);
      return res.status(error.message.includes('Invalid') ? 400 : 500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/visualization/:tenantId/:projectId/available-date-range
   * Get the available date range for the project's data
   */
  async getAvailableDateRange(req, res) {
    try {
      const { tenantId, projectId } = req.params;
      const { subprojectId } = req.query;

      logger.info(`[Visualization] Available date range request for tenant=${tenantId}, project=${projectId}`);

      const dateRange = await visualizationService.getAvailableDateRange(
        tenantId,
        projectId,
        subprojectId
      );

      return res.status(200).json({
        success: true,
        dateRange
      });
    } catch (error) {
      logger.error(`[Visualization] getAvailableDateRange error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/visualization/:tenantId/:projectId/all-flow-metrics-all
   * Get all flow metrics without date filtering
   */
  async getAllFlowMetricsAll(req, res) {
    try {
      const { tenantId, projectId } = req.params;
      const { subprojectId } = req.query;

      logger.info(`[Visualization] All flow metrics (all data) request for tenant=${tenantId}, project=${projectId}`);

      const data = await visualizationService.getAllFlowMetricsAll(
        tenantId,
        projectId,
        subprojectId
      );

      return res.status(200).json({
        success: true,
        metrics: {
          co2Flowrate: { data: data.co2Flowrate },
          waterFlowrate: { data: data.waterFlowrate },
          liquidTracer: { data: data.liquidTracer },
          energy: { data: data.energy },
          co2Purity: { data: data.co2Purity },
        },
      });
    } catch (error) {
      logger.error(`[Visualization] getAllFlowMetricsAll error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/visualization/:tenantId/:projectId/all-pressure-metrics-all
   * Get all pressure metrics without date filtering
   */
  async getAllPressureMetricsAll(req, res) {
    try {
      const { tenantId, projectId } = req.params;
      const { subprojectId } = req.query;

      logger.info(`[Visualization] All pressure metrics (all data) request for tenant=${tenantId}, project=${projectId}`);

      const data = await visualizationService.getAllPressureMetricsAll(
        tenantId,
        projectId,
        subprojectId
      );

      return res.status(200).json({
        success: true,
        metrics: {
          injectionPressure: {
            average: data.injectionPressure.average,
            count: data.injectionPressure.count,
          },
          tubingPressure: {
            average: data.tubingPressure.average,
            count: data.tubingPressure.count,
          },
          annulusPressure: {
            average: data.annulusPressure.average,
            count: data.annulusPressure.count,
          },
        },
      });
    } catch (error) {
      logger.error(`[Visualization] getAllPressureMetricsAll error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }

  /**
   * GET /api/visualization/:tenantId/:projectId/record-statistics-all
   * Get record statistics without date filtering
   */
  async getRecordStatisticsAll(req, res) {
    try {
      const { tenantId, projectId } = req.params;
      const { subprojectId } = req.query;

      logger.info(`[Visualization] Record statistics (all data) request for tenant=${tenantId}, project=${projectId}`);

      const statistics = await visualizationService.getRecordStatisticsAll(
        tenantId,
        projectId,
        subprojectId
      );

      return res.status(200).json({
        success: true,
        statistics: {
          totalRecords: statistics.totalRecords,
          processedRecords: statistics.processedRecords,
          anomaliesDetected: statistics.anomaliesDetected,
          complianceRate: statistics.complianceRate,
        },
      });
    } catch (error) {
      logger.error(`[Visualization] getRecordStatisticsAll error: ${error.message}`);
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  }
}

export default new VisualizationController();
