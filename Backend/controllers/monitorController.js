import * as dashboardService from '../service/monitorService.js';

export const getDashboard = async (req, res) => {
  try {
    const { rows, total } = await dashboardService.getAllMeasurements();
    res.status(200).json({
      message: 'Successfully retrieved dashboard data',
      totalRecords: total,
      data: rows,
    });
  } catch (error) {
    console.error('Error fetching dashboard:', error);
    res.status(500).json({ message: 'Internal Server Error' });
  }
};
