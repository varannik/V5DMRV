import pgPool from "../config/db.js";
import logger from "../logger.js";

const formatDateForDB = (dateInput) => {
  if (!dateInput) return null;

  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return dateInput;
  }

  let date;
  if (typeof dateInput === 'string') {
    date = new Date(dateInput);
  } else {
    date = dateInput;
  }

  if (isNaN(date.getTime())) {
    throw new Error(`Invalid date: ${dateInput}`);
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const checkTenantExists = async (tenantId) => {
  try {
    const result = await pgPool.query(
      "SELECT id FROM user_tenants WHERE tenant_id = $1 AND tenant_id IS NOT NULL",
      [tenantId]
    );
    const exists = result.rowCount > 0;
    logger.info(`Checked tenant existence for tenantId=${tenantId}: ${exists}`);
    return exists;
  } catch (error) {
    logger.error(`Error checking tenant existence for tenantId=${tenantId}: ${error.message}`);
    throw error;
  }
};

const createProject = async (projectData, createdBy) => {
  try {
    const formattedData = {
      ...projectData,
      start_date: formatDateForDB(projectData.start_date),
      end_date: formatDateForDB(projectData.end_date),
    };

    const result = await pgPool.query(
      `INSERT INTO projects 
        (tenant_id, name, description, project_type, location, coordinates, start_date, end_date, 
         expected_carbon_reduction, status, verification_status, metadata, created_by, registry, methodology)
       VALUES ($1, $2, $3, $4, $5, $6, TO_DATE($7, 'YYYY-MM-DD'), TO_DATE($8, 'YYYY-MM-DD'), $9, $10, $11, $12, $13, $14, $15)
       RETURNING 
         project_id, tenant_id, name, description, project_type, location, coordinates,
         TO_CHAR(start_date, 'YYYY-MM-DD') as start_date,
         TO_CHAR(end_date, 'YYYY-MM-DD') as end_date,
         expected_carbon_reduction, status, verification_status, metadata, created_by, registry, methodology, created_at, updated_at, deleted_at, is_deleted`,
      [
        formattedData.tenant_id,
        formattedData.name,
        formattedData.description,
        formattedData.project_type,
        formattedData.location,
        formattedData.coordinates,
        formattedData.start_date,
        formattedData.end_date,
        formattedData.expected_carbon_reduction,
        formattedData.status,
        formattedData.verification_status,
        formattedData.metadata,
        createdBy, // User email or identifier
        formattedData.registry || null, // Registry
        formattedData.methodology || null, // Methodology
      ]
    );
    logger.info(`Created project '${projectData.name}' for tenantId=${projectData.tenant_id} by user=${createdBy}`);
    return result.rows[0];
  } catch (error) {
    logger.error(`Error creating project for tenantId=${projectData.tenant_id}: ${error.message}`);
    throw error;
  }
};

const getProjectsByTenant = async (tenantId, userEmail, registry = null) => {
  try {
    logger.info(`📥 Getting projects: tenantId=${tenantId}, user=${userEmail}, registry=${registry || 'all'}`);
    
    let query_text = `SELECT 
         project_id, tenant_id, name, description, project_type, location, coordinates,
         TO_CHAR(start_date, 'YYYY-MM-DD') as start_date,
         TO_CHAR(end_date, 'YYYY-MM-DD') as end_date,
         expected_carbon_reduction, status, verification_status, metadata, created_by, registry, methodology, created_at, updated_at, deleted_at, is_deleted
       FROM projects 
       WHERE tenant_id = $1 
         AND is_deleted = FALSE
         AND (created_by = $2 OR created_by IS NULL)`;
    
    const params = [tenantId, userEmail];
    
    // Add registry filter if provided - STRICT filtering (case-insensitive)
    if (registry) {
      query_text += ` AND LOWER(registry) = LOWER($3)`;
      params.push(registry);
      logger.info(`🔍 Filtering projects by registry: ${registry}`);
    }
    
    query_text += ` ORDER BY created_at DESC`;
    
    const result = await pgPool.query(query_text, params);
    logger.info(`✅ Fetched ${result.rowCount} projects for tenantId=${tenantId}, user=${userEmail}, registry=${registry || 'all'}`);
    
    // Log the registries found in results for debugging
    if (result.rows.length > 0) {
      const registries = [...new Set(result.rows.map(p => p.registry || 'NULL'))];
      logger.info(`📊 Project registries in results: ${registries.join(', ')}`);
    }
    
    return result.rows;
  } catch (error) {
    logger.error(`Error fetching projects for tenantId=${tenantId}: ${error.message}`);
    throw error;
  }
};

const getProjectById = async (projectId) => {
  try {
    const result = await pgPool.query(
      `SELECT 
         project_id, tenant_id, name, description, project_type, location, coordinates,
         TO_CHAR(start_date, 'YYYY-MM-DD') as start_date,
         TO_CHAR(end_date, 'YYYY-MM-DD') as end_date,
         expected_carbon_reduction, status, verification_status, metadata, created_at, updated_at, deleted_at, is_deleted
       FROM projects WHERE project_id = $1`,
      [projectId]
    );
    logger.info(`Fetched project with projectId=${projectId}`);
    return result.rows[0];
  } catch (error) {
    logger.error(`Error fetching project with projectId=${projectId}: ${error.message}`);
    throw error;
  }
};

const updateProject = async (tenantId, projectId, projectData) => {
  try {
    const project = await getProjectById(projectId);
    if (!project) {
      logger.warn(`Update failed: Project not found for projectId=${projectId}`);
      throw new Error("Project not found");
    }
    if (project.tenant_id !== tenantId) {
      logger.warn(`Unauthorized update attempt for projectId=${projectId} by tenantId=${tenantId}`);
      throw new Error("Unauthorized: Tenant mismatch");
    }

    const formattedData = {
      ...projectData,
      start_date: projectData.start_date ? formatDateForDB(projectData.start_date) : null,
      end_date: projectData.end_date ? formatDateForDB(projectData.end_date) : null,
    };

    const result = await pgPool.query(
      `UPDATE projects 
       SET 
         name = COALESCE($1, name),
         description = COALESCE($2, description),
         project_type = COALESCE($3, project_type),
         location = COALESCE($4, location),
         coordinates = COALESCE($5, coordinates),
         start_date = COALESCE(TO_DATE($6, 'YYYY-MM-DD'), start_date),
         end_date = COALESCE(TO_DATE($7, 'YYYY-MM-DD'), end_date),
         expected_carbon_reduction = COALESCE($8, expected_carbon_reduction),
         status = COALESCE($9, status),
         verification_status = COALESCE($10, verification_status),
         metadata = COALESCE($11, metadata),
         updated_at = CURRENT_TIMESTAMP
       WHERE project_id = $12
       RETURNING 
         project_id, tenant_id, name, description, project_type, location, coordinates,
         TO_CHAR(start_date, 'YYYY-MM-DD') as start_date,
         TO_CHAR(end_date, 'YYYY-MM-DD') as end_date,
         expected_carbon_reduction, status, verification_status, metadata, created_at, updated_at, deleted_at, is_deleted`,
      [
        formattedData.name,
        formattedData.description,
        formattedData.project_type,
        formattedData.location,
        formattedData.coordinates,
        formattedData.start_date,
        formattedData.end_date,
        formattedData.expected_carbon_reduction,
        formattedData.status,
        formattedData.verification_status,
        formattedData.metadata,
        projectId,
      ]
    );

    logger.info(`Updated project with projectId=${projectId}`);
    return result.rows[0];
  } catch (error) {
    logger.error(`Error updating project with projectId=${projectId}: ${error.message}`);
    throw error;
  }
};

const deleteProject = async (projectId, tenantId) => {
  try {
    const projectResult = await pgPool.query(
      `UPDATE projects
       SET is_deleted = TRUE,
       updated_at = CURRENT_TIMESTAMP
       WHERE project_id = $1 AND tenant_id = $2 AND is_deleted = FALSE
       RETURNING *`,
      [projectId, tenantId]
    );

    if (projectResult.rowCount === 0) {
      logger.warn(`Delete failed: Project not found or already deleted projectId=${projectId}, tenantId=${tenantId}`);
      return null;
    }

    logger.info(`Project soft-deleted: projectId=${projectId}, tenantId=${tenantId}`);

    const subprojectsResult = await pgPool.query(
      `UPDATE subprojects
       SET is_deleted = TRUE,
       updated_at = CURRENT_TIMESTAMP
       WHERE project_id = $1 AND tenant_id = $2 AND is_deleted = FALSE
       RETURNING subproject_id`,
      [projectId, tenantId]
    );

    logger.info(`Soft-deleted ${subprojectsResult.rowCount} subprojects for projectId=${projectId}`);

    return projectResult.rows[0];
  } catch (err) {
    logger.error(`Error deleting project ${projectId}: ${err.stack || err}`);
    throw err;
  }
};

export {
  checkTenantExists,
  createProject,
  getProjectsByTenant,
  updateProject,
  getProjectById,
  deleteProject
};