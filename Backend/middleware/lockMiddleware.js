import { query } from '../config/dbConnection.js';

/**
 * Middleware to check if a record is locked before allowing modifications
 * @param {string} tableName - The name of the table to check
 * @param {string} idParamName - The name of the parameter containing the record ID
 * @param {string} idColumnName - The name of the ID column in the database (default: 'id')
 */
export const checkLock = (tableName, idParamName, idColumnName = 'id') => {
  return async (req, res, next) => {
    // Only check for modification requests
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      return next();
    }

    try {
      const id = req.params[idParamName] || req.body[idParamName] || req.query[idParamName];
      
      if (!id) {
        return next();
      }

      const sql = `SELECT is_locked FROM ${tableName} WHERE ${idColumnName} = $1`;
      const { rows } = await query(sql, [id]);

      if (rows.length > 0 && rows[0].is_locked) {
        return res.status(403).json({
          success: false,
          error: 'Immutable Data: This record is locked and cannot be modified as it is part of a verified or generated report.',
          code: 'DATA_LOCKED'
        });
      }

      next();
    } catch (error) {
      console.error(`Lock Check Error (${tableName}):`, error);
      // In case of DB error, we allow the request but log it. 
      // In a strict production environment, you might want to block.
      next();
    }
  };
};
