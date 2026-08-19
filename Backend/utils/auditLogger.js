import { query } from '../config/dbConnection.js';

/**
 * Logs an action to the audit_logs table
 * @param {Object} req - Express request object (optional)
 * @param {string} action - Action performed (e.g., 'INSERT', 'UPDATE', 'DELETE', 'LOCK')
 * @param {string} entityType - Type of entity (e.g., 'measurements', 'projects')
 * @param {string} entityId - ID of the entity
 * @param {Object} oldValue - Previous state of the entity (optional)
 * @param {Object} newValue - New state of the entity (optional)
 * @param {string} userId - User ID performing the action (if req is not provided)
 */
export const logAudit = async ({
  req,
  action,
  entityType,
  entityId,
  oldValue = null,
  newValue = null,
  userId = null
}) => {
  try {
    const finalUserId = userId || (req && req.user ? req.user.email || req.user.sub : 'system');
    const ipAddress = req ? req.ip || req.headers['x-forwarded-for'] || req.connection.remoteAddress : 'internal';
    const userAgent = req ? req.headers['user-agent'] : 'internal';

    const sql = `
      INSERT INTO audit_logs 
      (user_id, action, entity_type, entity_id, old_value, new_value, ip_address, user_agent)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `;

    const params = [
      finalUserId,
      action,
      entityType,
      entityId,
      oldValue ? JSON.stringify(oldValue) : null,
      newValue ? JSON.stringify(newValue) : null,
      ipAddress,
      userAgent
    ];

    await query(sql, params);
  } catch (error) {
    console.error('Audit Logging Error:', error);
    // We don't throw here to avoid breaking the main operation if audit logging fails
  }
};
