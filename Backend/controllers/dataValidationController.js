import dataService from "../service/dataValidationService.js";

export default class dataController {
  static async getResults(req, res) {
    try {
      const { subprojectId, jobId } = req.params;
      const results = await dataService.getAllResults(subprojectId, jobId);
      return res.status(200).json({
        success: true,
        data: results,
      });
    } catch (error) {
      console.error("Controller error:", error.message);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch calculation results",
      });
    }
  }
}
