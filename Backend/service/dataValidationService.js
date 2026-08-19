import pgPool from "../config/db.js";

export default class dataService {
  static async getAllResults(subprojectId, jobId) {
    const query = `
    SELECT 
      result_id,
      job_id,
      calculation_step,
      input_values,
      formula_used,
      calculated_value,
      unit,
      created_at
    FROM calculation_results
    WHERE job_id = $1 
      AND job_id IN (
        SELECT job_id FROM calculation_jobs WHERE subproject_id = $2
      )
    ORDER BY created_at DESC;
  `;

    try {
      const { rows } = await pgPool.query(query, [jobId, subprojectId]);
      return rows;
    } catch (error) {
      console.error("Error fetching calculation results:", error);
      throw new Error("Database query failed");
    }
  }
}