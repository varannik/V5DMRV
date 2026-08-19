import { getMeasurementsFlat } from "../service/measurementService.js";
import db from "../config/db.js";
import logger from "../logger.js";

const fetchMeasurementsFlat = async (req, res) => {
  try {
    const { project_id, subproject_id, methodology } = req.query;

    logger.info("Incoming request params:", {
      project_id,
      subproject_id,
      methodology,
    });

    if (!project_id || !subproject_id || !methodology) {
      logger.warn("Missing required query params", {
        project_id,
        subproject_id,
        methodology,
      });
      return res.status(400).json({
        error: "project_id, subproject_id, and methodology are required",
      });
    }

    const data = await getMeasurementsFlat(db, {
      projectId: project_id,
      subprojectId: subproject_id,
      methodologyCode: methodology,
      tenantContext: req.tenantContext,
    });

    logger.info(
      `Fetched ${data.length} measurement rows for project ${project_id}, subproject ${subproject_id}, methodology ${methodology}`
    );

    res.json(data);
  } catch (err) {
    logger.error("Fetch measurements failed:", err);
    res.status(500).json({ error: "Failed to fetch measurements" });
  }
};


export default fetchMeasurementsFlat;
