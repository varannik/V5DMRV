import pgPool from "../config/db.js";

export const getAllMeasurements = async () => {
  // ✅ FIX: Query BOTH measurements and file_upload_measurements tables
  const result = await pgPool.query(`
    SELECT *, 'measurements' as source_table FROM measurements
    UNION ALL
    SELECT *, 'file_upload_measurements' as source_table FROM file_upload_measurements
  `);

  const countResult = await pgPool.query(`
    SELECT 
      (SELECT COUNT(*) FROM measurements) as measurements_count,
      (SELECT COUNT(*) FROM file_upload_measurements) as file_upload_count,
      (SELECT COUNT(*) FROM measurements) + (SELECT COUNT(*) FROM file_upload_measurements) as total
  `);

  return {
    rows: result.rows,
    total: parseInt(countResult.rows[0].total, 10),
    breakdown: {
      measurements: parseInt(countResult.rows[0].measurements_count, 10),
      fileUpload: parseInt(countResult.rows[0].file_upload_count, 10)
    }
  };
};
