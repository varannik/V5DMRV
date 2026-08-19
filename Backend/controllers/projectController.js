import logger from '../logger.js';
import {
  checkTenantExists,
  createProject,
  getProjectsByTenant as getProjectsService,
  updateProject as updateProjectService,
  deleteProject,
} from '../service/projectService.js';
import { readCatalog } from './protocolCatalogController.js';
import { query as dbQuery } from '../config/dbConnection.js';
import { automateCreateCertifyProject, isAutomatorReady } from '../service/isometricUiAutomator.js';
import isometricCertifyService from '../service/isometricCertifyService.js';

// Create / Register project
const registerProject = async (req, res) => {
  try {
    const projectData = req.body;
    const userEmail = req.email || req.username; // Get user email from auth middleware
    
    // Basic validation
    if (!projectData.name || projectData.name.trim() === '') {
      logger.warn(`Project creation failed: name is required`);
      return res.status(400).json({ error: 'Project name is required' });
    }
    
    const tenantExists = await checkTenantExists(projectData.tenant_id);
    if (!tenantExists) {
      logger.warn(`Tenant ID not found: ${projectData.tenant_id}`);
      return res.status(404).json({ error: 'Tenant ID not found' });
    }
    
    const project = await createProject(projectData, userEmail);
    logger.info(`Project created successfully: projectId=${project.project_id} tenantId=${projectData.tenant_id} by user=${userEmail}`);
    res.status(201).json({ message: 'Project created successfully', project });
  } catch (err) {
    logger.error(`Full DB Error: ${err.stack || err}`);
    res.status(500).json({ error: err.message });
  }
};

// Get projects by tenant
const getProjectsByTenant = async (req, res) => {
  try {
    const tenantId = req.params.tenantId;
    const userEmail = req.email || req.username; // Get user email from auth middleware
    const registry = req.query.registry || null; // Get registry filter from query params
    
    logger.info(`📥 GET /projects/${tenantId}?registry=${registry || 'none'} - User: ${userEmail}`);
    
    const tenantExists = await checkTenantExists(tenantId);

    if (!tenantExists) {
      logger.warn(`Tenant ID not found while fetching projects: ${tenantId}`);
      return res.status(404).json({ error: 'Tenant ID not found' });
    }

    const projects = await getProjectsService(tenantId, userEmail, registry);
    logger.info(`✅ Returning ${projects.length} projects for tenantId=${tenantId}, user=${userEmail}, registry=${registry || 'all'}`);
    res.json({ projects });
  } catch (err) {
    logger.error(`❌ Error fetching projects: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
};

// Update project
const updateProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const projectData = req.body;
    const { tenant_id } = projectData;

    // 🔍 DEBUG: Log incoming update data
    logger.info(`📝 Project update request received:`, {
      projectId,
      tenant_id,
      start_date: projectData.start_date,
      end_date: projectData.end_date,
      fullBody: projectData
    });

    const tenantExists = await checkTenantExists(tenant_id);
    if (!tenantExists) {
      logger.warn(`Tenant ID not found for update: ${tenant_id}`);
      return res.status(404).json({ error: "Tenant ID not found" });
    }

    const updatedProject = await updateProjectService(tenant_id, projectId, projectData);
    logger.info(`Project updated successfully: projectId=${projectId} tenantId=${tenant_id}`, {
      updated_start_date: updatedProject.start_date,
      updated_end_date: updatedProject.end_date
    });

    res.status(200).json({
      message: "Project updated successfully",
      project: updatedProject,
    });
  } catch (err) {
    if (err.message === "Project not found") {
      logger.warn(`Project not found: projectId=${req.params.projectId}`);
      return res.status(404).json({ error: err.message });
    }
    if (err.message === "Unauthorized: Tenant mismatch") {
      logger.warn(`Unauthorized update attempt: projectId=${req.params.projectId} tenantId=${req.body.tenant_id}`);
      return res.status(403).json({ error: err.message });
    }

    logger.error(`Error updating project: ${err.stack || err}`);
    res.status(500).json({ error: "Database error" });
  }
};

const deleteProjectController = async (req, res) => {
  try {
    const { projectId } = req.params;
    // Support both query params (preferred for DELETE) and body
    const tenant_id = req.query.tenant_id || req.body.tenant_id;

    if (!tenant_id) {
      logger.warn(`Tenant ID missing in request for deleting project ${projectId}`);
      return res.status(400).json({ error: "tenant_id is required" });
    }

    const deletedProject = await deleteProject(projectId, tenant_id);

    if (!deletedProject) {
      return res.status(404).json({ error: "Project not found or already deleted" });
    }

    res.json({
      message: `Project ${deletedProject.project_id} and its subprojects deleted successfully`
    });
  } catch (err) {
    logger.error(`Error deleting project ${req.params.projectId}: ${err.stack || err}`);
    res.status(500).json({ error: "Database error" });
  }
};

// ----------------------------------------------------------------------------
// Isometric-mirrored project creation
// ----------------------------------------------------------------------------
//
// Builds a clipboard-friendly payload + Certify deep link for the user to
// finish project creation on Isometric, since the public Isometric API has
// no `POST /mrv/v0/projects` endpoint today (see
// Backend/docs/isometric-endpoint-matrix.md). The new project is created
// locally with `certify_link_status='pending_link'` so the auto-link
// poller can flip it to 'linked' once the user clicks Create on Certify.
// ----------------------------------------------------------------------------

const formatModuleLine = (m) => {
  const ver = m?.version ? ` (${m.version})` : '';
  return `  - ${m?.name || m?.key || 'Module'}${ver}`;
};

const buildClipboardPayload = ({ name, description, pathwayLabel, protocol, countryName, countryCode, modules }) => {
  const lines = [];
  lines.push(`Project title: ${name || ''}`);
  if (description) lines.push(`Description: ${description}`);
  if (pathwayLabel) lines.push(`Pathway: ${pathwayLabel}`);
  if (protocol) {
    const pv = protocol.version ? ` (${protocol.version})` : '';
    lines.push(`Protocol: ${protocol.name}${pv}`);
  }
  const country = countryName ? `${countryName} (${countryCode || ''})`.trim() : countryCode;
  if (country) lines.push(`Country: ${country}`);
  if (Array.isArray(modules) && modules.length) {
    lines.push('Modules:');
    modules.forEach((m) => lines.push(formatModuleLine(m)));
  }
  return lines.join('\n');
};

/**
 * POST /api/parity/projects/create-with-certify
 *
 * Body: {
 *   tenant_id, name, description, country_code, pathway, protocol_slug,
 *   selected_modules?: [{key,name,version,group,required}],
 *   is_sandbox?: boolean
 * }
 *
 * Returns: { success, localProjectId, project, certify: { deepLink, clipboardPayload, linkStatus } }
 */
const createWithCertify = async (req, res) => {
  try {
    const userEmail = req.email || req.username;
    const {
      tenant_id,
      name,
      description,
      country_code,
      pathway,
      protocol_slug,
      selected_modules,
      is_sandbox,
      // Optional passthrough fields the legacy create accepts
      project_type,
      location,
      start_date,
      end_date,
      registry,
      methodology,
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Project name is required' });
    }
    if (!tenant_id) {
      return res.status(400).json({ success: false, message: 'tenant_id is required' });
    }

    const tenantExists = await checkTenantExists(tenant_id);
    if (!tenantExists) {
      return res.status(404).json({ success: false, message: 'Tenant ID not found' });
    }

    // Resolve catalog metadata so we can persist denormalized labels (and
    // build a human-readable clipboard payload).
    const catalog = await readCatalog();
    const pathwayDef = (catalog.pathways || []).find((p) => p.key === pathway) || null;
    const protocolDef = (catalog.protocols || []).find((p) => p.slug === protocol_slug) || null;
    const countryDef = (catalog.countries || []).find((c) => c.code === country_code) || null;

    // If the caller didn't send a module list, fall back to the protocol's
    // required modules so the project always has *something* sensible.
    const modulesForCertify = Array.isArray(selected_modules) && selected_modules.length
      ? selected_modules
      : (protocolDef?.modules || []).filter((m) => m.required).map((m) => ({
          key: m.key, name: m.name, version: m.version, group: m.group, required: m.required,
        }));

    const sandbox = is_sandbox !== false; // default sandbox on
    const deepLink = sandbox
      ? (catalog.deepLink?.sandbox || 'https://registry.sandbox.isometric.com/account/certify')
      : (catalog.deepLink?.production || 'https://registry.isometric.com/account/certify');

    const clipboardPayload = buildClipboardPayload({
      name,
      description,
      pathwayLabel: pathwayDef?.label || pathway,
      protocol: protocolDef ? { name: protocolDef.name, version: protocolDef.version } : null,
      countryName: countryDef?.name,
      countryCode: country_code,
      modules: modulesForCertify,
    });

    // Step 1 — write the row through the existing service (so registry,
    // methodology, dates, etc. behave identically to the legacy create).
    const created = await createProject(
      {
        tenant_id,
        name: String(name).trim(),
        description: description || null,
        project_type: project_type || pathwayDef?.label || null,
        location: location || countryDef?.name || null,
        start_date: start_date || null,
        end_date: end_date || null,
        status: 'draft',
        verification_status: 'pending',
        metadata: {
          source: 'minrv_isometric_mirror',
          sandbox,
          pathway: pathwayDef ? { key: pathwayDef.key, label: pathwayDef.label } : { key: pathway },
          protocol: protocolDef
            ? { slug: protocolDef.slug, name: protocolDef.name, version: protocolDef.version }
            : null,
        },
        registry: registry || 'Isometric',
        methodology: methodology || protocolDef?.name || null,
      },
      userEmail
    );

    const localProjectId = created.project_id;

    // Step 2 — backfill the new Certify-shaped columns + the pending payload.
    // Done as a separate UPDATE so the legacy createProject service stays
    // untouched and we don't ripple this signature into every caller.
    await dbQuery(
      `UPDATE projects
          SET pathway                 = $1,
              protocol_slug           = $2,
              protocol_version        = $3,
              protocol_name           = $4,
              country_code            = $5,
              selected_modules        = $6::jsonb,
              certify_link_status     = 'pending_link',
              certify_pending_payload = $7::jsonb,
              certify_link_attempts_at = NULL,
              updated_at              = NOW()
        WHERE project_id = $8`,
      [
        pathwayDef?.key || pathway || null,
        protocolDef?.slug || protocol_slug || null,
        protocolDef?.version || null,
        protocolDef?.name || null,
        country_code || null,
        JSON.stringify(modulesForCertify),
        JSON.stringify({
          deepLink,
          clipboardPayload,
          sandbox,
          builtAt: new Date().toISOString(),
        }),
        localProjectId,
      ]
    );

    logger.info(
      `🪪 Created MinRV project '${name}' (${localProjectId}) in pending_link state — pathway=${pathway}, protocol=${protocol_slug}`
    );

    // ----------------------------------------------------------------------
    // Background sync to Isometric Certify (Puppeteer-driven UI automation)
    //
    // Isometric's public API has no `POST /mrv/v0/projects` (verified
    // 2026-05). The only way to keep the user inside MinRV — never visiting
    // Certify — is to drive Certify's web UI from a headless browser using
    // the MinRV org's shared service-account credentials.
    //
    // This runs fire-and-forget so the API response is instant. On success
    // we immediately call mapProject() to flip the local row to 'linked';
    // otherwise the existing 30s auto-link poller and the deep-link handoff
    // modal still work.
    // ----------------------------------------------------------------------
    const automatorEnabled = isAutomatorReady();
    if (automatorEnabled) {
      const draft = {
        name: String(name).trim(),
        description: description || '',
        countryCode: country_code || null,
        countryName: countryDef?.name || null,
        pathwayLabel: pathwayDef?.label || null,
        protocolName: protocolDef?.name || null,
        modules: modulesForCertify,
      };
      // Use setImmediate so any thrown error here can't ever crash the
      // request that already returned a 201.
      setImmediate(async () => {
        try {
          const result = await automateCreateCertifyProject(draft);
          if (result?.success && result.isometricProjectId) {
            await isometricCertifyService.mapProject(
              tenant_id,
              localProjectId,
              result.isometricProjectId,
              {
                name: draft.name,
                pathway: draft.pathwayLabel,
                supplierId: result.supplierId,
                autoCreated: true,
                via: 'ui_automator',
              }
            );
            await dbQuery(
              `UPDATE projects
                  SET certify_link_status = 'linked',
                      metadata = COALESCE(metadata, '{}'::jsonb) || $2::jsonb,
                      updated_at = NOW()
                WHERE project_id = $1`,
              [
                localProjectId,
                JSON.stringify({
                  isometric_project_id: result.isometricProjectId,
                  linked_via: 'ui_automator',
                  linked_at: new Date().toISOString(),
                }),
              ]
            );
            logger.info(
              `🤖✅ Background automator linked project ${localProjectId} → ${result.isometricProjectId}`
            );
          } else {
            logger.warn(
              `🤖⚠️ Background automator could not create project ${localProjectId} on Certify: ${result?.error || 'unknown'}. Falling back to deep-link handoff.`
            );
          }
        } catch (e) {
          logger.error(
            `🤖❌ Background automator crashed for ${localProjectId}: ${e.stack || e.message}`
          );
        }
      });
    }

    res.status(201).json({
      success: true,
      message: automatorEnabled
        ? 'Project created locally — Certify sync running in the background.'
        : 'Project created locally — finish creation on Isometric Certify to link.',
      localProjectId,
      project: { ...created, certify_link_status: 'pending_link' },
      certify: {
        deepLink,
        clipboardPayload,
        linkStatus: 'pending_link',
        sandbox,
        autoCreating: automatorEnabled,
        protocol: protocolDef
          ? { slug: protocolDef.slug, name: protocolDef.name, version: protocolDef.version }
          : null,
      },
    });
  } catch (err) {
    logger.error(`createWithCertify error: ${err.stack || err.message}`);
    res.status(500).json({ success: false, message: err.message });
  }
};

export {
  registerProject,
  getProjectsByTenant,
  updateProject,
  deleteProjectController,
  createWithCertify,
};
