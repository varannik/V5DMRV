import pool from '../config/db.js';
import logger from '../logger.js';

class DataMappingController {
  async saveMapping(req, res) {
    try {
      const { subprojectId, projectId, mappings } = req.body;
      
      if (!subprojectId || !mappings) {
        return res.status(400).json({ error: 'subprojectId and mappings are required' });
      }

      await pool.query(
        `INSERT INTO data_mappings (subproject_id, project_id, mappings, updated_at)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
         ON CONFLICT (subproject_id) DO UPDATE SET
         mappings = EXCLUDED.mappings,
         updated_at = CURRENT_TIMESTAMP`,
        [subprojectId, projectId, JSON.stringify(mappings)]
      );

      res.json({ success: true, message: 'Data mappings saved successfully' });
    } catch (error) {
      logger.error(`Error saving data mapping: ${error.message}`);
      res.status(500).json({ error: 'Failed to save data mappings' });
    }
  }

  async getMapping(req, res) {
    try {
      const { subprojectId } = req.params;
      const result = await pool.query(
        'SELECT mappings FROM data_mappings WHERE subproject_id = $1',
        [subprojectId]
      );
      
      res.json({
        success: true,
        mappings: result.rows[0]?.mappings || null
      });
    } catch (error) {
      logger.error(`Error getting data mapping: ${error.message}`);
      res.status(500).json({ error: 'Failed to get data mappings' });
    }
  }
}

export default new DataMappingController();
