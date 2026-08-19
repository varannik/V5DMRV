import pgPool from "../config/db.js";
import logger from "../logger.js";

/**
 * Check if tenant exists
 */
const checkTenantExists = async (tenantId) => {
  try {
    const result = await pgPool.query(
      "SELECT id FROM user_tenants WHERE tenant_id = $1 AND tenant_id IS NOT NULL",
      [tenantId]
    );
    const exists = result.rowCount > 0;
    logger.info(`Tenant check for ID ${tenantId}: ${exists ? "Exists" : "Not Found"}`);
    return exists;
  } catch (error) {
    logger.error(`Error checking tenant existence for ID ${tenantId}: ${error.message}`);
    throw error;
  }
};

/**
 * Check if project belongs to tenant
 */
const checkProjectBelongsToTenant = async (projectId, tenantId) => {
  try {
    const result = await pgPool.query(
      "SELECT project_id FROM projects WHERE project_id = $1 AND tenant_id = $2",
      [projectId, tenantId]
    );
    const belongs = result.rowCount > 0;
    logger.info(
      `Project ${projectId} ${belongs ? "belongs" : "does not belong"} to Tenant ${tenantId}`
    );
    return belongs;
  } catch (error) {
    logger.error(`Error checking project-tenant relation: ${error.message}`);
    throw error;
  }
};

/**
 * Create new subproject
 */
const createSubproject = async (subprojectData, createdBy) => {
  const { project_id, tenant_id, name, description, subproject_type, area_hectares, status } =
    subprojectData;

  try {
    const result = await pgPool.query(
      `INSERT INTO subprojects
        (project_id, tenant_id, name, description, subproject_type, area_hectares, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [project_id, tenant_id, name, description, subproject_type, area_hectares, status, createdBy]
    );

    logger.info(
      `Subproject created successfully under Project ${project_id} (Tenant ${tenant_id}) by user=${createdBy}`
    );
    return result.rows[0];
  } catch (error) {
    logger.error(`Error creating subproject for Project ${subprojectData.project_id}: ${error.message}`);
    throw error;
  }
};

/**
 * Get all subprojects by tenant and project
 */
const getSubprojectsByTenantAndProject = async (tenantId, projectId, userEmail) => {
  try {
    const result = await pgPool.query(
      "SELECT * FROM subprojects WHERE tenant_id = $1 AND project_id = $2 AND is_deleted = FALSE AND (created_by = $3 OR created_by IS NULL)",
      [tenantId, projectId, userEmail]
    );

    logger.info(
      `Fetched ${result.rowCount} subprojects for Project ${projectId} (Tenant ${tenantId}, User ${userEmail})`
    );
    return result.rows;
  } catch (error) {
    logger.error(`Error fetching subprojects for Project ${projectId}: ${error.message}`);
    throw error;
  }
};

/**
 * Update subproject
 */
const updateSubproject = async (subprojectId, tenantId, projectId, updatedData) => {
  const { name, description, subproject_type, area_hectares, status } = updatedData;

  try {
    const result = await pgPool.query(
      `UPDATE subprojects
       SET name = $1,
           description = $2,
           subproject_type = $3,
           area_hectares = $4,
           status = $5,
           updated_at = CURRENT_TIMESTAMP
       WHERE subproject_id = $6
         AND tenant_id = $7
         AND project_id = $8
         AND is_deleted = FALSE
       RETURNING *`,
      [name, description, subproject_type, area_hectares, status, subprojectId, tenantId, projectId]
    );

    if (result.rowCount > 0) {
      logger.info(`Subproject ${subprojectId} updated successfully.`);
    } else {
      logger.warn(`No subproject found for update: ID ${subprojectId}`);
    }

    return result.rows[0];
  } catch (error) {
    logger.error(`Error updating subproject ${subprojectId}: ${error.message}`);
    throw error;
  }
};

/**
 * Soft delete subproject
 */
const deleteSubproject = async (subprojectId, tenantId, projectId) => {
  try {
    const result = await pgPool.query(
      `UPDATE subprojects
       SET is_deleted = TRUE,
           updated_at = CURRENT_TIMESTAMP
       WHERE subproject_id = $1
         AND tenant_id = $2
         AND project_id = $3
         AND is_deleted = FALSE
       RETURNING *`,
      [subprojectId, tenantId, projectId]
    );

    if (result.rowCount > 0) {
      logger.info(`Subproject ${subprojectId} soft deleted successfully.`);
    } else {
      logger.warn(`Subproject ${subprojectId} not found or already deleted.`);
    }

    return result.rows[0];
  } catch (error) {
    logger.error(`Error deleting subproject ${subprojectId}: ${error.message}`);
    throw error;
  }
};

export {
  checkTenantExists,
  checkProjectBelongsToTenant,
  createSubproject,
  getSubprojectsByTenantAndProject,
  deleteSubproject,
  updateSubproject,
};
