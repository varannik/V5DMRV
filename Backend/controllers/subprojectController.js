import logger from "../logger.js";
import {
  checkTenantExists,
  checkProjectBelongsToTenant,
  createSubproject,
  getSubprojectsByTenantAndProject as getSubprojectsService,
  updateSubproject,
  deleteSubproject
} from '../service/subprojectService.js';

// POST /api/subprojects
const registerSubproject = async (req, res) => {
  try {
    const { tenant_id, project_id } = req.body;
    const userEmail = req.email || req.username; // Get user email from auth middleware
    
    const tenantExists = await checkTenantExists(tenant_id);
    if (!tenantExists) {
      logger.warn(`Tenant ID ${tenant_id} not found for creating subproject`);
      return res.status(404).json({ error: 'Tenant ID not found' });
    }
    const projectValid = await checkProjectBelongsToTenant(project_id, tenant_id);
    if (!projectValid) {
      logger.warn(`Project ID ${project_id} not found for Tenant ${tenant_id}`);
      return res.status(404).json({ error: 'Project ID not found for this tenant' });
    }
    const subproject = await createSubproject(req.body, userEmail);
    logger.info(`Subproject ${subproject.subproject_id} created under Project ${project_id} (Tenant ${tenant_id}) by user=${userEmail}`);
    res.status(201).json({ message: 'Subproject created successfully', subproject });
  } catch (err) {
    logger.error(`Error creating subproject: ${err.stack || err}`);
    res.status(500).json({ error: 'Database error' });
  }
};

// GET /api/subprojects/:tenantId/:projectId
const getSubprojectsByTenantAndProject = async (req, res) => {
  try {
    const { tenantId, projectId } = req.params;
    const userEmail = req.email || req.username; // Get user email from auth middleware
    
    const tenantExists = await checkTenantExists(tenantId);
    if (!tenantExists) {
      logger.warn(`Tenant ID ${tenantId} not found for fetching subprojects`);
      return res.status(404).json({ error: 'Tenant ID not found' });
    }
    const projectValid = await checkProjectBelongsToTenant(projectId, tenantId);
    if (!projectValid) {
      logger.warn(`Project ID ${projectId} not found for Tenant ${tenantId}`);
      return res.status(404).json({ error: 'Project ID not found for this tenant' });
    }
    const subprojects = await getSubprojectsService(tenantId, projectId, userEmail);
    logger.info(`Fetched ${subprojects.length} subprojects for Project ${projectId} (Tenant ${tenantId}, User ${userEmail})`);
    res.json({ subprojects });
  } catch (err) {
    logger.error(`Error fetching subprojects: ${err.stack || err}`);
    res.status(500).json({ error: 'Database error' });
  }
};

// PUT /api/subprojects/:subprojectId
const updateSubprojectController = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    const { tenant_id, project_id } = req.body;
    const tenantExists = await checkTenantExists(tenant_id);
    if (!tenantExists) {
      logger.warn(`Tenant ID ${tenant_id} not found for updating subproject ${subprojectId}`);
      return res.status(404).json({ error: 'Tenant ID not found' });
    }
    const projectValid = await checkProjectBelongsToTenant(project_id, tenant_id);
    if (!projectValid) {
      logger.warn(`Project ID ${project_id} not found for Tenant ${tenant_id} when updating subproject ${subprojectId}`);
      return res.status(404).json({ error: 'Project ID not found for this tenant' });
    }
    const updatedSubproject = await updateSubproject(subprojectId, tenant_id, project_id, req.body);
    if (!updatedSubproject) {
      logger.warn(`Subproject ${subprojectId} not found or already deleted`);
      return res.status(404).json({ error: 'Subproject not found or already deleted' });
    }
    logger.info(`Subproject ${subprojectId} updated successfully`);
    res.json({ message: 'Subproject updated successfully', subproject: updatedSubproject });
  } catch (err) {
    logger.error(`Error updating subproject ${req.params.subprojectId}: ${err.stack || err}`);
    res.status(500).json({ error: 'Database error' });
  }
};

// DELETE /api/subprojects/:subprojectId
const deleteSubprojectController = async (req, res) => {
  try {
    const { subprojectId } = req.params;
    // Support both query params (preferred for DELETE) and body
    const tenant_id = req.query.tenant_id || req.body.tenant_id;
    const project_id = req.query.project_id || req.body.project_id;
    
    if (!tenant_id || !project_id) {
      logger.warn(`Missing tenant_id or project_id for deleting subproject ${subprojectId}`);
      return res.status(400).json({ error: 'tenant_id and project_id are required' });
    }

    const tenantExists = await checkTenantExists(tenant_id);
    if (!tenantExists) {
      logger.warn(`Tenant ID ${tenant_id} not found for deleting subproject ${subprojectId}`);
      return res.status(404).json({ error: 'Tenant ID not found' });
    }
    const projectValid = await checkProjectBelongsToTenant(project_id, tenant_id);
    if (!projectValid) {
      logger.warn(`Project ID ${project_id} not found for Tenant ${tenant_id} when deleting subproject ${subprojectId}`);
      return res.status(404).json({ error: 'Project ID not found for this tenant' });
    }
    const deletedSubproject = await deleteSubproject(subprojectId, tenant_id, project_id);
    if (!deletedSubproject) {
      logger.warn(`Subproject ${subprojectId} not found or already deleted`);
      return res.status(404).json({ error: 'Subproject not found or already deleted' });
    }
    logger.info(`Subproject ${subprojectId} deleted successfully`);
    res.json({ message: 'Subproject deleted successfully' });
  } catch (err) {
    logger.error(`Error deleting subproject ${req.params.subprojectId}: ${err.stack || err}`);
    res.status(500).json({ error: 'Database error' });
  }
};

export {
  registerSubproject,
  getSubprojectsByTenantAndProject,
  updateSubprojectController,
  deleteSubprojectController
};
