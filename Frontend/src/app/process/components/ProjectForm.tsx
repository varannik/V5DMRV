import React, { useEffect, useRef, useState } from "react";
import {
  Form,
  Input,
  DatePicker,
  Button,
  Select,
  InputNumber,
  message,
  Modal,
  Card,
  Popconfirm,
  Typography,
  Row,
  Col,
  Tooltip,
  Divider,
  Steps,
  Badge,
  Switch,
} from "antd";
import dayjs from "dayjs";
import {
  EditOutlined,
  DeleteOutlined,
  PlusOutlined,
  SearchOutlined,
  ProjectOutlined,
  EnvironmentOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  FileTextOutlined,
  GlobalOutlined,
  NumberOutlined,
RocketOutlined,
FolderOpenOutlined,
BarChartOutlined,
  ThunderboltOutlined,
  StarOutlined,
  EyeOutlined,
  ToolOutlined,
  LoadingOutlined,
  CheckOutlined,
  CloseOutlined,
  InfoCircleOutlined,
  CompassOutlined,
DeploymentUnitOutlined,
ArrowLeftOutlined,
  ArrowRightOutlined,
  InfoOutlined,
  SafetyOutlined,
  ClusterOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import styles from "./ProjectForm.module.css";
import registryStyles from "./CreditRegistry.module.css";
import { useAppContext } from "@/context/AppContext";
import {
  PostProjectForm,
  DeleteProject,
  UpdateProject,
} from "@/app/services/api/postProjectForm";
import {
  PostSubProject,
  GetProjects,
  GetSubProjects,
  UpdateSubProject,
  DeleteSubProject,
} from "@/app/services/api/postSubProject";
import { getTenantId } from "@/app/utils/localStorage";
import {
  getIsometricCertifyProjects,
  getIsometricProjects,
  getIsometricProject,
  getIsometricCertifyProject,
  syncIsometricProject,
  mapIsometricProject,
  getIsometricProjectMappings,
  attemptAutoLink,
} from "@/app/services/api/isometricAPI";
import { markSandbox, getSandboxStatus } from "@/app/services/api/parityAPI";
import CreateProjectWizard, { CertifyHandoffModal } from "./CreateProjectWizard";

const { Option } = Select;
const { Text, Paragraph, Title } = Typography;

interface Project {
  project_id: string | number;
  name: string;
  description: string;
  project_type: string;
  location?: string;
  coordinates?: string;
  start_date?: string | null;
  end_date?: string | null;
  expected_carbon_reduction?: number;
  status: string;
  verification_status: string;
  metadata: Record<string, unknown>;
  // Certify-mirrored columns (added by createProjectCertifyColumns migration)
  pathway?: string | null;
  protocol_slug?: string | null;
  protocol_name?: string | null;
  protocol_version?: string | null;
  country_code?: string | null;
  selected_modules?: any[] | null;
  certify_link_status?: 'unlinked' | 'pending_link' | 'linked' | 'manually_linked' | null;
  certify_pending_payload?: { deepLink?: string; clipboardPayload?: string; sandbox?: boolean } | null;
}

interface SubProject {
  subproject_id: string | number;
  project_id: string | number;
  name: string;
  description?: string;
  subproject_type?: string;
  area_hectares?: number;
  status: string;
}

const ProjectForm: React.FC = () => {
  const [projectForm] = Form.useForm();
  const [subProjectForm] = Form.useForm();
  const { setFormSaved, setCurrent, setNavigateFrom } = useAppContext();
  const [messageApi, contextHolder] = message.useMessage();
  const tenantId = getTenantId() || "";
  const [projects, setProjects] = useState<Project[]>([]);
  const [subprojects, setSubprojects] = useState<SubProject[]>([]);
  const [isProjectModalVisible, setIsProjectModalVisible] = useState(false);
  const [isSubProjectModalVisible, setIsSubProjectModalVisible] =
    useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [editingSubproject, setEditingSubproject] = useState<SubProject | null>(
    null
  );
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedSubproject, setSelectedSubproject] =
    useState<SubProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filteredProjects, setFilteredProjects] = useState<Project[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedRegistry, setSelectedRegistry] = useState<string | null>(null);
  const [selectedMethodology, setSelectedMethodology] = useState<string | null>(
    null
  );
  const [currentStep, setCurrentStep] = useState(0);

  // === Isometric Import State ===
  const [isImportModalVisible, setIsImportModalVisible] = useState(false);
  const [isometricProjects, setIsometricProjects] = useState<any[]>([]);
  const [isometricLoading, setIsometricLoading] = useState(false);
  const [importingProjectId, setImportingProjectId] = useState<string | null>(null);
  const [projectMappings, setProjectMappings] = useState<Record<string, any>>({});
  const [isometricSearchTerm, setIsometricSearchTerm] = useState('');
  const [syncingProjectId, setSyncingProjectId] = useState<string | null>(null);

  // === Isometric-mirrored project create wizard ===
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  // Reopen-handoff state: when the user closed the post-create modal but
  // wants to retry copying / pasting the Certify ID from a project card.
  const [reopenHandoff, setReopenHandoff] = useState<{
    open: boolean;
    localProjectId: string | null;
    deepLink: string | null;
    clipboardPayload: string | null;
  }>({ open: false, localProjectId: null, deepLink: null, clipboardPayload: null });
  // Tracks per-project link attempts so the polling hook backs off.
  const lastAutoLinkAtRef = useRef<Record<string, number>>({});

  // Track previous registry to detect changes
  const [previousRegistry, setPreviousRegistry] = useState<string | null>(null);

  // Load registry and methodology from localStorage on mount
  useEffect(() => {
    const registry =
      localStorage.getItem("selectedRegistry") ||
      localStorage.getItem("verifiedRegistry");
    const methodology = localStorage.getItem("selectedMethodology");
    
    setSelectedRegistry(registry);
    setPreviousRegistry(registry);
    setSelectedMethodology(methodology);
  }, []);

  // Listen for registry changes from other components
  useEffect(() => {
    const handleRegistryChange = (event: any) => {
      const newRegistry = event.detail?.registry || 
        localStorage.getItem("selectedRegistry") ||
        localStorage.getItem("verifiedRegistry");
      const newMethodology = event.detail?.methodology || 
        localStorage.getItem("selectedMethodology");
      
      if (newRegistry !== previousRegistry && previousRegistry !== null) {
        // Registry actually changed - clear selections
        setSelectedProject(null);
        setSelectedSubproject(null);
        setProjects([]);
        setFilteredProjects([]);
        setSubprojects([]);
        localStorage.removeItem("selectedProjectId");
        localStorage.removeItem("selectedSubprojectId");
        localStorage.removeItem("projectname");
        localStorage.removeItem("subprojectname");
        localStorage.removeItem("selectedProject");
      }
      
      setSelectedRegistry(newRegistry);
      setPreviousRegistry(newRegistry);
      setSelectedMethodology(newMethodology);
    };
    
    window.addEventListener('registryChanged', handleRegistryChange);
    
    return () => {
      window.removeEventListener('registryChanged', handleRegistryChange);
    };
  }, [previousRegistry]);

    const fetchProjects = async () => {
      if (!tenantId) {
        setLoading(false);
        return;
      }
      
      // IMPORTANT: Don't fetch if registry is not set yet - wait for it
      if (!selectedRegistry) {
          setLoading(false);
        return;
      }
      
      // Skip if registry is "none" - this shouldn't happen in normal flow
      if (selectedRegistry === "none") {
          setLoading(false);
        return;
      }
      
      setLoading(true);
      
      try {
        // Always pass the registry for strict filtering
        const res = await GetProjects(tenantId, selectedRegistry);
        const projectList: Project[] = res.projects || [];
        
        setProjects(projectList);
        setFilteredProjects(projectList);

        const selectedProjectId = localStorage.getItem("selectedProjectId");
        if (selectedProjectId && projectList.length > 0) {
          const project = projectList.find(
            (p: Project) => String(p.project_id) === String(selectedProjectId)
          );
          if (project) {
            setSelectedProject(project);
            localStorage.setItem("projectname", project.name); // Ensure name is synced
            localStorage.setItem("selectedProject", JSON.stringify(project)); // Full sync
            
            // ✅ SYNC DATES: Ensure project dates in localStorage match the latest from DB
            if (project.start_date) {
              localStorage.setItem("projectStartDate", project.start_date);
            } else {
              localStorage.removeItem("projectStartDate");
            }
            
            if (project.end_date) {
              localStorage.setItem("projectEndDate", project.end_date);
            } else {
              localStorage.removeItem("projectEndDate");
            }

            await fetchSubprojects(String(selectedProjectId));
          }
        }
      } catch (error) {
        console.error("Error fetching projects:", error);
        messageApi.error("Failed to load projects");
      } finally {
        setLoading(false);
      }
    };

    const fetchSubprojects = async (projectId: string) => {
      try {
        const res = await GetSubProjects(tenantId, projectId);
        const subList = res.subprojects || [];
        setSubprojects(subList);
        
        // Restore sub-project selection if it exists in list
        const storedSubprojectId = localStorage.getItem("selectedSubprojectId");
        if (storedSubprojectId && subList.length > 0) {
          const sub = subList.find((s: SubProject) => String(s.subproject_id) === String(storedSubprojectId));
          if (sub) {
            setSelectedSubproject(sub);
          }
        }
      } catch (error) {
        console.error("Error fetching subprojects:", error);
      }
    };


  useEffect(() => {
    fetchProjects();
  }, [selectedRegistry]);

  // ----------------------------------------------------------------------
  // Auto-link poller for `pending_link` projects
  //
  // Background watchdog that retries the auto-link match every ~30s for the
  // first 10 minutes of a project's life, then backs off to 5-min cadence.
  // Designed to be idempotent: each project is throttled by
  // `lastAutoLinkAtRef` and the backend bails early if the project has
  // already moved out of `pending_link`.
  // ----------------------------------------------------------------------
  useEffect(() => {
    const pending = projects.filter((p) => p.certify_link_status === "pending_link");
    if (pending.length === 0) return;

    let cancelled = false;
    const tick = async () => {
      const now = Date.now();
      let needsRefresh = false;
      for (const p of pending) {
        if (cancelled) return;
        const id = String(p.project_id);
        const last = lastAutoLinkAtRef.current[id] || 0;
        const ageMs = now - new Date((p as any).created_at || now).getTime();
        const cadence = ageMs < 10 * 60 * 1000 ? 30_000 : 5 * 60_000;
        if (now - last < cadence) continue;
        lastAutoLinkAtRef.current[id] = now;
        try {
          const res = await attemptAutoLink(id);
          if (res?.linked) needsRefresh = true;
        } catch {
          /* swallow — best-effort polling */
        }
      }
      if (needsRefresh && !cancelled) {
        await fetchProjects();
      }
    };
    // First pass after a small delay so a freshly-created project gets a
    // fair chance to land on Certify before we hammer the API.
    const initial = setTimeout(() => { void tick(); }, 8_000);
    const interval = setInterval(tick, 30_000);
    return () => {
      cancelled = true;
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [projects]);

  const handleSearch = (value: string) => {
    setSearchTerm(value);
  };

  useEffect(() => {
    if (searchTerm) {
        const filtered = projects.filter(
          (project) =>
            (project.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
            (project.description || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
            (project.project_type || "").toLowerCase().includes(searchTerm.toLowerCase())
        );
      setFilteredProjects(filtered);
    } else {
      setFilteredProjects(projects);
    }
  }, [searchTerm, projects]);

    const onFinish = async (values: any) => {
      // Robustly get all form values
      const allValues = { ...projectForm.getFieldsValue(true), ...values };
      const projectName = (allValues.name || "").trim();
      
      if (!projectName) {
        messageApi.error("Project name is required. Please go back to Step 1 and fill it.");
        setCurrentStep(0);
        return;
      }
      setIsSubmitting(true);
      
      // Parse metadata safely
      let processedMetadata = {};
      try {
        if (allValues.metadata) {
          processedMetadata = typeof allValues.metadata === 'string' 
            ? JSON.parse(allValues.metadata) 
            : allValues.metadata;
        }
      } catch (e) {
        console.error("Error parsing metadata:", e);
        processedMetadata = { raw: allValues.metadata };
      }

      // Merge isometric_project_id into metadata if provided
      if (allValues.isometric_project_id) {
        (processedMetadata as any).isometric_project_id = allValues.isometric_project_id;
      }

      const projectPayload = {
        tenant_id: tenantId,
        name: projectName,
        description: allValues.description || editingProject?.description,
        project_type: allValues.project_type || editingProject?.project_type,
        location: allValues.location || editingProject?.location || null,
        coordinates: allValues.coordinates || editingProject?.coordinates || null,
        start_date: allValues.start_date ? (dayjs.isDayjs(allValues.start_date) ? allValues.start_date.format("YYYY-MM-DD") : allValues.start_date) : (editingProject?.start_date ? dayjs(editingProject.start_date).format("YYYY-MM-DD") : null),
        end_date: allValues.end_date ? (dayjs.isDayjs(allValues.end_date) ? allValues.end_date.format("YYYY-MM-DD") : allValues.end_date) : (editingProject?.end_date ? dayjs(editingProject.end_date).format("YYYY-MM-DD") : null),
        expected_carbon_reduction: allValues.expected_carbon_reduction !== undefined ? allValues.expected_carbon_reduction : (editingProject?.expected_carbon_reduction || 0),
        status: allValues.status || editingProject?.status || "active",
        verification_status: allValues.verification_status || editingProject?.verification_status || "pending",
        registry: selectedRegistry || editingProject?.metadata?.registry || null,
        methodology: selectedMethodology || editingProject?.metadata?.methodology || null,
        metadata: processedMetadata,
      };

    try {
      let persistedProjectId: string | null = null;
      if (editingProject) {
        await UpdateProject(String(editingProject.project_id), projectPayload);
        persistedProjectId = String(editingProject.project_id);
        messageApi.success("Project updated successfully!");
      } else {
        const createRes = await PostProjectForm(projectPayload);
        persistedProjectId =
          createRes?.project?.project_id || createRes?.data?.project_id || createRes?.project_id || null;
        messageApi.success("Project created successfully!");

        // Auto-create mapping if isometric_project_id was provided
        const isoId = allValues.isometric_project_id;
        if (isoId && persistedProjectId) {
          try {
            await mapIsometricProject({
              localProjectId: String(persistedProjectId),
              isometricProjectId: isoId,
              metadata: { name: projectName },
            });
            localStorage.setItem("isometricProjectId", isoId);
            localStorage.setItem("isometricProjectName", projectName || isoId);
          } catch (mapErr) {
            console.warn("Auto-mapping failed (can be done manually):", mapErr);
          }
        }
      }

      // Persist the sandbox flag via the parity API. Best-effort; never
      // blocks project creation.
      if (persistedProjectId) {
        try {
          await markSandbox(String(persistedProjectId), !!allValues.is_sandbox);
          if (allValues.is_sandbox) {
            window.dispatchEvent(new CustomEvent("sandboxFlagChanged"));
          }
        } catch (sandboxErr) {
          console.warn("Sandbox flag save failed (non-critical):", sandboxErr);
        }
      }
      await fetchProjects();
      window.dispatchEvent(new CustomEvent("projectUpdated"));
      handleProjectModalCancel();
    } catch (error: any) {
      messageApi.error(`Error: ${error?.message || "Operation failed"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const subFormOnFinish = async (values: any) => {
    const subProjectPayload = {
      tenant_id: tenantId,
      project_id: values.projectName,
      name: values.subProjectName,
      description: values.subDescription || editingSubproject?.description || null,
      subproject_type: values.subproject_type || editingSubproject?.subproject_type || null,
      area_hectares: values.area_hectares !== undefined ? values.area_hectares : (editingSubproject?.area_hectares || 0),
      status: values.subStatus || editingSubproject?.status || "active",
    };

    try {
      if (editingSubproject) {
        await UpdateSubProject(String(editingSubproject.subproject_id), subProjectPayload);
        messageApi.success("Sub-Project updated successfully!");
      } else {
        await PostSubProject(subProjectPayload);
        messageApi.success("Sub-Project added successfully!");
      }
      if (selectedProject) await fetchSubprojects(String(selectedProject.project_id));
      window.dispatchEvent(new CustomEvent("subprojectUpdated"));
      handleSubProjectModalCancel();
    } catch (error: any) {
      messageApi.error(`Error: ${error?.message || "Operation failed"}`);
    }
  };

  const showProjectModal = () => {
    setIsProjectModalVisible(true);
    setEditingProject(null);
    projectForm.resetFields();
    setCurrentStep(0);
  };

  const handleProjectModalCancel = () => {
    setIsProjectModalVisible(false);
    projectForm.resetFields();
    setEditingProject(null);
    setCurrentStep(0);
  };

  const handleSubProjectModalCancel = () => {
    setIsSubProjectModalVisible(false);
    subProjectForm.resetFields();
    setEditingSubproject(null);
  };

  const handleSubProjectModalOpen = () => {
    subProjectForm.resetFields();
    if (selectedProject) {
      subProjectForm.setFieldsValue({ projectName: selectedProject.project_id });
    }
    setIsSubProjectModalVisible(true);
  };

  const handleEditProject = (project: Project) => {
    setEditingProject(project);
    projectForm.setFieldsValue({
      name: project.name,
      description: project.description,
      project_type: project.project_type,
      location: project.location,
      coordinates: project.coordinates,
      start_date: project.start_date ? dayjs(project.start_date) : null,
      end_date: project.end_date ? dayjs(project.end_date) : null,
      expected_carbon_reduction: project.expected_carbon_reduction,
      status: project.status,
      verification_status: project.verification_status,
      metadata: JSON.stringify(project.metadata),
      is_sandbox: false,
    });
    // Hydrate the sandbox flag asynchronously — keeps the modal snappy.
    (async () => {
      try {
        const resp = await getSandboxStatus(String(project.project_id));
        projectForm.setFieldsValue({ is_sandbox: !!resp?.isSandbox });
      } catch { /* ignore */ }
    })();
    setCurrentStep(0);
    setIsProjectModalVisible(true);
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await DeleteProject(projectId);
      messageApi.success("Project deleted");
      fetchProjects();
      window.dispatchEvent(new CustomEvent("projectUpdated"));
    } catch (error: any) {
      messageApi.error("Failed to delete project");
    }
  };

  const handleSelectProject = (project: Project) => {
    if (selectedProject?.project_id === project.project_id) {
      // Toggle off
      setSelectedProject(null);
      setSelectedSubproject(null);
      setSubprojects([]);
      localStorage.removeItem("selectedProjectId");
      localStorage.removeItem("projectname");
      localStorage.removeItem("selectedProject");
      localStorage.removeItem("projectStartDate");
      localStorage.removeItem("projectEndDate");
      localStorage.removeItem("selectedSubprojectId");
      localStorage.removeItem("subprojectname");
      localStorage.removeItem("selectedSubproject");
      messageApi.info("Project deselected");
    } else {
      // Select new
      setSelectedProject(project);
      localStorage.setItem("selectedProjectId", String(project.project_id));
      localStorage.setItem("projectname", project.name);
      localStorage.setItem("selectedProject", JSON.stringify(project));
      
      // ✅ Save project dates to localStorage for Data Mapping
      if (project.start_date) {
        localStorage.setItem("projectStartDate", project.start_date);
      } else {
        localStorage.removeItem("projectStartDate");
      }
      
      if (project.end_date) {
        localStorage.setItem("projectEndDate", project.end_date);
      } else {
        localStorage.removeItem("projectEndDate");
      }

      fetchSubprojects(String(project.project_id));
      
      // If this project is linked to an Isometric project, store that mapping
      const mapping = projectMappings[String(project.project_id)];
      if (mapping) {
        localStorage.setItem('isometricProjectId', mapping.isometric_project_id);
        localStorage.setItem('isometricProjectName', mapping.metadata?.name || project.name || '');
        localStorage.setItem('isometricProjectUrl', mapping.metadata?.url || '');
        console.log('🔗 Isometric project linked:', mapping.isometric_project_id);
      } else {
        // Check metadata for isometric_project_id (from imported projects)
        try {
          const meta = typeof project.metadata === 'string' ? JSON.parse(project.metadata) : project.metadata;
          if (meta?.isometric_project_id) {
            localStorage.setItem('isometricProjectId', meta.isometric_project_id);
            localStorage.setItem('isometricProjectName', meta.name || project.name || '');
            localStorage.setItem('isometricProjectUrl', meta.isometric_url || '');
            console.log('🔗 Isometric project from metadata:', meta.isometric_project_id);
          }
        } catch (e) {}
      }
      
      messageApi.success(`Selected Project: ${project.name}`);
    }
  };

  const handleSelectSubproject = (subproject: SubProject) => {
    if (selectedSubproject?.subproject_id === subproject.subproject_id) {
      // Toggle off
      setSelectedSubproject(null);
      localStorage.removeItem("selectedSubprojectId");
      localStorage.removeItem("subprojectname");
      localStorage.removeItem("selectedSubproject");
      messageApi.info("Sub-project deselected");
    } else {
      // Select new
      setSelectedSubproject(subproject);
      localStorage.setItem("selectedSubprojectId", String(subproject.subproject_id));
      localStorage.setItem("subprojectname", subproject.name);
      localStorage.setItem("selectedSubproject", JSON.stringify(subproject));
      messageApi.success(`Selected Sub-project: ${subproject.name}`);
    }
  };

  const handleEditSubproject = (subproject: SubProject) => {
    setEditingSubproject(subproject);
    subProjectForm.setFieldsValue({
      projectName: subproject.project_id,
      subProjectName: subproject.name,
      subDescription: subproject.description,
      subproject_type: subproject.subproject_type,
      area_hectares: subproject.area_hectares,
      subStatus: subproject.status,
    });
    setIsSubProjectModalVisible(true);
  };

  const handleDeleteSubproject = async (subprojectId: string) => {
    try {
      await DeleteSubProject(subprojectId);
      messageApi.success("Subproject deleted");
      if (selectedProject) fetchSubprojects(String(selectedProject.project_id));
      window.dispatchEvent(new CustomEvent("subprojectUpdated"));
    } catch (error: any) {
      messageApi.error("Failed to delete subproject");
    }
  };

  const getStatusColor = (status: string | null | undefined) => {
    const s = (status || "").toLowerCase();
    if (s === "active") return "#10b981";
    if (s === "pending") return "#f59e0b";
    if (s === "archived") return "#94a3b8";
    return "#3b82f6";
  };

  const handleNext = async () => {
    const fields = currentStep === 0 ? ["name", "description", "project_type"] : 
                   currentStep === 1 ? [] : ["metadata"];
    try {
      await projectForm.validateFields(fields);
      setCurrentStep(prev => prev + 1);
    } catch (e) {}
  };

  // === ISOMETRIC: Fetch only our organisation's projects from Certify API ===
  const fetchIsometricProjects = async () => {
    setIsometricLoading(true);
    try {
      const certifyRes = await getIsometricCertifyProjects({ first: 50 });
      const certifyProjects = certifyRes?.success
        ? (certifyRes.data?.nodes || []) : [];

      // Enrich with registry details (supplier, status, etc.) for our own projects only
      let registryLookup: Record<string, any> = {};
      try {
        const registryRes = await getIsometricProjects({ first: '50' });
        if (registryRes?.success) {
          for (const p of (registryRes.data?.nodes || [])) {
            registryLookup[p.id] = p;
          }
        }
      } catch { /* registry enrichment is optional */ }

      const orgProjects = certifyProjects.map((p: any) => {
        const regMatch = registryLookup[p.id];
        return {
          ...p,
          ...(regMatch || {}),
          _source: 'certify',
          status: regMatch?.status || p.status || 'draft',
          supplier: regMatch?.supplier || null,
        };
      });

      console.log(`📋 Fetched ${orgProjects.length} organisation projects from Isometric Certify`);
      setIsometricProjects(orgProjects);
    } catch (error) {
      console.error('Failed to fetch Isometric projects:', error);
      messageApi.error('Failed to fetch Isometric projects. Check connection.');
    } finally {
      setIsometricLoading(false);
    }
  };

  // === ISOMETRIC: Fetch existing project mappings ===
  const fetchProjectMappings = async () => {
    try {
      const res = await getIsometricProjectMappings(tenantId || 'default');
      if (res?.success && res.data) {
        const mappingsByIsoId: Record<string, any> = {};
        const mappingsByLocalId: Record<string, any> = {};
        for (const m of res.data) {
          mappingsByIsoId[m.isometric_project_id] = m;
          mappingsByLocalId[String(m.local_project_id)] = m;
        }
        setProjectMappings(mappingsByLocalId);
      }
    } catch (err) {
      console.warn('Could not fetch project mappings:', err);
    }
  };

  // Load mappings when Isometric is selected
  useEffect(() => {
    if (selectedRegistry?.toLowerCase() === 'isometric') {
      fetchProjectMappings();
    }
  }, [selectedRegistry, projects]);

  // === ISOMETRIC: Sync a local project with latest data from both Registry + Certify APIs ===
  const syncProjectFromIsometric = async (localProject: Project, silent = false) => {
    const mapping = projectMappings[String(localProject.project_id)];
    const isoProjectId = mapping?.isometric_project_id || (() => {
      try {
        const meta = typeof localProject.metadata === 'string' ? JSON.parse(localProject.metadata) : localProject.metadata;
        return meta?.isometric_project_id;
      } catch { return null; }
    })();

    if (!isoProjectId) {
      if (!silent) messageApi.warning('This project is not linked to an Isometric project');
      return;
    }

    setSyncingProjectId(String(localProject.project_id));
    try {
      // Use unified sync endpoint that merges Registry + Certify data
      // with Certify (sandbox) dates taking priority
      let isoData: any = null;

      try {
        const syncRes = await syncIsometricProject(isoProjectId);
        if (syncRes?.success) isoData = syncRes.data;
      } catch {
        // Fallback: try both APIs individually in parallel
        const [registryRes, certifyRes] = await Promise.allSettled([
          getIsometricProject(isoProjectId),
          getIsometricCertifyProject(isoProjectId),
        ]);
        const regData = registryRes.status === 'fulfilled' && registryRes.value?.success ? registryRes.value.data : null;
        const certData = certifyRes.status === 'fulfilled' && certifyRes.value?.success ? certifyRes.value.data : null;

        if (regData || certData) {
          // Extract dates with Certify priority
          const cp = certData?.crediting_periods?.[0];
          const certifyStart = cp?.start_date || cp?.started_on || null;
          const certifyEnd = cp?.end_date || cp?.ended_on || null;
          const registryStart = regData?.crediting_period_start || null;
          const registryEnd = regData?.crediting_period_end || null;

          isoData = {
            ...(regData || {}),
            ...(certData || {}),
            start_date: certifyStart || registryStart || null,
            end_date: certifyEnd || registryEnd || null,
          };
        }
      }

      if (!isoData) {
        if (!silent) messageApi.error('Failed to fetch project from Isometric');
        return;
      }

      // Map Isometric data to local project fields
      const updates: any = {
        tenant_id: tenantId,
        name: isoData.name || localProject.name,
      };

      // Sync dates — use the authoritative merged dates
      if (isoData.start_date) {
        updates.start_date = isoData.start_date;
      } else if (isoData.crediting_period_start) {
        updates.start_date = isoData.crediting_period_start;
      }
      if (isoData.end_date) {
        updates.end_date = isoData.end_date;
      } else if (isoData.crediting_period_end) {
        updates.end_date = isoData.crediting_period_end;
      }

      // Sync location
      if (isoData.location?.country_name) {
        updates.location = isoData.location.country_name;
      } else if (isoData.country_code && isoData.country_code !== localProject.location) {
        updates.location = isoData.country_code;
      }

      // Sync status
      if (isoData.status) {
        updates.verification_status = isoData.status;
        if (isoData.status === 'validated' || isoData.status === 'verified') {
          updates.status = 'active';
        }
      }

      // Sync credits if available
      if (isoData.issued_credits_total?.credits > 0) {
        updates.expected_carbon_reduction = isoData.issued_credits_total.credits;
      }

      // Update metadata with latest Isometric data
      let existingMeta: any = {};
      try {
        existingMeta = typeof localProject.metadata === 'string' ? JSON.parse(localProject.metadata) : (localProject.metadata || {});
      } catch { existingMeta = {}; }
      
      updates.metadata = JSON.stringify({
        ...existingMeta,
        isometric_project_id: isoData.id || isoProjectId,
        isometric_status: isoData.status,
        isometric_short_code: isoData.short_code,
        isometric_url: isoData.url,
        isometric_pathway: isoData.pathway,
        isometric_protocol_slug: isoData.protocol_slug,
        isometric_country_code: isoData.country_code,
        isometric_validator_name: isoData.validator_name,
        isometric_verifier_name: isoData.current_verifier_name,
        isometric_issued_credits: isoData.issued_credits_total?.credits || 0,
        isometric_retired_credits: isoData.retired_credits_total?.credits || 0,
        last_synced_at: new Date().toISOString(),
      });

      await UpdateProject(String(localProject.project_id), updates);

      // Update localStorage dates
      if (updates.start_date) localStorage.setItem("projectStartDate", updates.start_date);
      if (updates.end_date) localStorage.setItem("projectEndDate", updates.end_date);

      // Dispatch event so DataMappings and other components can react
      window.dispatchEvent(new CustomEvent('isometricProjectSynced', {
        detail: { start_date: updates.start_date, end_date: updates.end_date },
      }));

      // Also update the mapping
      try {
        await mapIsometricProject({
          tenantId: tenantId || 'default',
          localProjectId: String(localProject.project_id),
          isometricProjectId: isoData.id || isoProjectId,
          metadata: {
            name: isoData.name,
            status: isoData.status,
            pathway: isoData.pathway,
            supplierId: isoData.supplier?.id,
            shortCode: isoData.short_code,
            url: isoData.url,
          },
        });
      } catch (e) {
        console.warn('Mapping update failed (non-critical):', e);
      }

      if (!silent) {
        messageApi.success(`Synced "${isoData.name}" from Isometric! Dates: ${updates.start_date || 'N/A'} → ${updates.end_date || 'N/A'}`);
      }
      
      // Refresh projects
      await fetchProjects();
      await fetchProjectMappings();

    } catch (error: any) {
      console.error('Sync from Isometric failed:', error);
      if (!silent) messageApi.error(`Sync failed: ${error?.message || 'Unknown error'}`);
    } finally {
      setSyncingProjectId(null);
    }
  };

  // === ISOMETRIC: Auto-sync all linked projects on mount + poll every 5 min ===
  const isoSyncingRef = useRef(false);
  const isoSyncDoneRef = useRef(false);
  useEffect(() => {
    if (selectedRegistry?.toLowerCase() !== 'isometric') return;
    if (Object.keys(projectMappings).length === 0) return;
    if (projects.length === 0) return;
    // Only run the initial sync once; polling handles subsequent syncs
    if (isoSyncDoneRef.current) return;

    let cancelled = false;

    const syncAll = async () => {
      if (cancelled || isoSyncingRef.current) return;
      isoSyncingRef.current = true;
      try {
        for (const project of projects) {
          if (cancelled) break;
          const mapping = projectMappings[String(project.project_id)];
          if (mapping) {
            await syncProjectFromIsometric(project, true); // silent sync
          }
        }
        isoSyncDoneRef.current = true;
      } finally {
        isoSyncingRef.current = false;
      }
    };

    // Sync immediately on first load
    syncAll();

    // Poll every 5 minutes to pick up sandbox changes automatically
    const interval = setInterval(() => {
      isoSyncDoneRef.current = false; // allow the next poll to run
      syncAll();
    }, 5 * 60 * 1000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [projectMappings, projects, selectedRegistry]);

  // === ISOMETRIC: Import a project from Isometric ===
  const handleImportIsometricProject = async (isoProject: any) => {
    setImportingProjectId(isoProject.id);
    try {
      // Map Isometric project type to our categories
      const pathwayToType: Record<string, string> = {
        'direct_air_capture': 'Carbon Capture',
        'biomass_carbon_removal_and_storage': 'Nature Based Solutions',
        'enhanced_weathering': 'Nature Based Solutions',
        'ocean_alkalinity_enhancement': 'Nature Based Solutions',
      };
      const projectType = pathwayToType[isoProject.pathway] || pathwayToType[isoProject.process_key] || 'Carbon Capture';
      
      // Map Isometric country code to location name
      const countryName = isoProject.location?.country_name || isoProject.country_code || 'Global';
      
      // Build coordinates if available
      const coordinates = isoProject.location?.latitude && isoProject.location?.longitude
        ? `${isoProject.location.latitude}, ${isoProject.location.longitude}` : null;
      
      // Create local project with Isometric data pre-filled
      const projectPayload = {
        tenant_id: tenantId,
        name: isoProject.name,
        description: isoProject.description || isoProject.short_description || `Imported from Isometric: ${isoProject.name} (${isoProject.id})`,
        project_type: projectType,
        location: countryName,
        coordinates: coordinates,
        start_date: isoProject.crediting_period_start || null,
        end_date: isoProject.crediting_period_end || null,
        expected_carbon_reduction: isoProject.issued_credits_total?.credits || 0,
        status: isoProject.status === 'validated' || isoProject.status === 'verified' ? 'active' : 'pending',
        verification_status: isoProject.status || 'pending',
        registry: selectedRegistry || 'Isometric',
        methodology: isoProject.protocol_slug || isoProject.process_key || null,
        metadata: JSON.stringify({
          isometric_project_id: isoProject.id,
          isometric_short_code: isoProject.short_code,
          isometric_url: isoProject.url,
          isometric_pathway: isoProject.pathway,
          isometric_process_key: isoProject.process_key,
          isometric_protocol_slug: isoProject.protocol_slug,
          isometric_supplier_id: isoProject.supplier?.id,
          isometric_supplier_name: isoProject.supplier?.organisation?.name,
          isometric_country_code: isoProject.country_code,
          isometric_risk_of_reversal: isoProject.risk_of_reversal,
          isometric_status: isoProject.status,
        }),
      };

      // 1. Create local project
      const createRes = await PostProjectForm(projectPayload);
      const localProjectId = createRes?.project?.project_id || createRes?.project_id;
      
      if (!localProjectId) {
        messageApi.error('Project created but could not get local project ID');
        return;
      }

      // 2. Create the mapping in isometric_project_mapping table
      try {
        await mapIsometricProject({
          tenantId: tenantId || 'default',
          localProjectId: String(localProjectId),
          isometricProjectId: isoProject.id,
          metadata: {
            name: isoProject.name,
            status: isoProject.status,
            pathway: isoProject.pathway,
            supplierId: isoProject.supplier?.id,
            shortCode: isoProject.short_code,
            url: isoProject.url,
          },
        });
      } catch (mapErr) {
        console.warn('Project mapping save failed (non-critical):', mapErr);
      }

      // 3. Store Isometric project ID in localStorage for downstream use
      localStorage.setItem('isometricProjectId', isoProject.id);
      localStorage.setItem('isometricProjectName', isoProject.name || '');
      localStorage.setItem('isometricProjectUrl', isoProject.url || '');

      // 4. Auto-create a default sub-project (Isometric has no sub-project concept)
      let subProjectId: string | null = null;
      try {
        const subRes = await PostSubProject({
          tenant_id: tenantId,
          project_id: localProjectId,
          name: isoProject.name, // Same name as project
          description: `Default monitoring unit for ${isoProject.name}`,
          subproject_type: 'monitoring',
          area_hectares: 0,
          status: 'active',
        });
        subProjectId = subRes?.subproject?.subproject_id || subRes?.subproject_id || null;
      } catch (subErr) {
        console.warn('Auto sub-project creation failed (non-critical):', subErr);
      }

      // 5. Auto-select the imported project + sub-project so user can proceed immediately
      const createdProject = createRes?.project || createRes;
      if (createdProject) {
        setSelectedProject(createdProject);
        localStorage.setItem("selectedProjectId", String(localProjectId));
        localStorage.setItem("projectname", isoProject.name);
        localStorage.setItem("selectedProject", JSON.stringify(createdProject));
        if (createdProject.start_date) localStorage.setItem("projectStartDate", createdProject.start_date);
        if (createdProject.end_date) localStorage.setItem("projectEndDate", createdProject.end_date);
      }

      if (subProjectId) {
        const subObj = { subproject_id: subProjectId, project_id: localProjectId, name: isoProject.name, status: 'active', subproject_type: 'monitoring' };
        setSelectedSubproject(subObj as any);
        setSubprojects([subObj as any]);
        localStorage.setItem("selectedSubprojectId", String(subProjectId));
        localStorage.setItem("subprojectname", isoProject.name);
        localStorage.setItem("selectedSubproject", JSON.stringify(subObj));
      }

      messageApi.success(`Imported "${isoProject.name}" from Isometric! Project and sub-project are ready.`);
      
      // Refresh local projects list and close modal
      await fetchProjects();
      await fetchProjectMappings();
      setIsImportModalVisible(false);

    } catch (error: any) {
      console.error('Import Isometric project failed:', error);
      messageApi.error(`Import failed: ${error?.message || 'Unknown error'}`);
    } finally {
      setImportingProjectId(null);
    }
  };

  // === ISOMETRIC: Filter projects in import modal ===
  const filteredIsometricProjects = isometricProjects.filter(p => {
    if (!isometricSearchTerm) return true;
    const term = isometricSearchTerm.toLowerCase();
    return (
      (p.name || '').toLowerCase().includes(term) ||
      (p.id || '').toLowerCase().includes(term) ||
      (p.pathway || '').toLowerCase().includes(term) ||
      (p.supplier?.organisation?.name || '').toLowerCase().includes(term) ||
      (p.country_code || '').toLowerCase().includes(term)
    );
  });

  // Check if an Isometric project is already imported
  const isAlreadyImported = (isoProjectId: string): boolean => {
    return Object.values(projectMappings).some(
      (m: any) => m.isometric_project_id === isoProjectId
    );
  };

  return (
    <div className={styles.formWrapper}>
      {contextHolder}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <Title level={2} style={{ 
            margin: 0, 
            fontWeight: 800, 
            letterSpacing: '-0.5px',
            color: "black",
            fontSize: "28px"
          }}>
            Project Ecosystem
          </Title>
          <Text style={{ fontSize: '13px', color: '#6b7280', fontWeight: '500' }}>Orchestrate and monitor your carbon offset initiatives</Text>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <Input 
            prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
            placeholder="Search initiatives..."
            onChange={e => handleSearch(e.target.value)}
            style={{ width: 240, borderRadius: 12, height: 40, border: '1.5px solid #f1f5f9' }}
          />
            {selectedRegistry?.toLowerCase() === 'isometric' && (
              <Button 
                icon={<GlobalOutlined />} 
                onClick={() => {
                  setIsImportModalVisible(true);
                  fetchIsometricProjects();
                }}
                style={{
                  height: 40,
                  borderRadius: 12,
                  fontWeight: 600,
                  background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                  color: '#fff',
                  border: 'none',
                }}
              >
                Import from Isometric
              </Button>
            )}
            <Button 
              type="primary" 
              icon={<PlusOutlined />} 
              onClick={() => setIsWizardOpen(true)}
              className={styles.primaryButton}
            >
              New Project
            </Button>

        </div>
      </div>

      <div className={styles.sectionContainer}>
        {loading ? (
          <div style={{ padding: '60px', textAlign: 'center', width: '100%' }}>
            <LoadingOutlined style={{ fontSize: 40, color: '#ff914d' }} spin />
            <div style={{ marginTop: 16, color: '#64748b', fontWeight: 500 }}>Orchestrating ecosystem...</div>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div style={{ padding: '60px', textAlign: 'center', background: '#f8fafc', borderRadius: 24, border: '1px dashed #e2e8f0', width: '100%' }}>
            <FolderOpenOutlined style={{ fontSize: 48, color: '#cbd5e1', marginBottom: 16 }} />
            <Title level={4} style={{ margin: 0, color: '#475569', fontWeight: 700 }}>No initiatives found</Title>
            <Paragraph type="secondary" style={{ marginTop: 8 }}>
              {searchTerm 
                ? `No projects matching "${searchTerm}" were found in this registry.`
                : "Your project ecosystem is empty. Click \"New Project\" to begin."}
            </Paragraph>
            {searchTerm && (
              <Button type="link" onClick={() => setSearchTerm("")} style={{ color: '#ff914d', fontWeight: 600 }}>
                Clear search filter
              </Button>
            )}
          </div>
        ) : (
          <Row gutter={[20, 20]}>
            {filteredProjects.map(project => (
              <Col xs={24} md={12} lg={8} key={project.project_id}>
                <Card 
                  className={`${styles.projectCard} ${selectedProject?.project_id === project.project_id ? styles.selectedCard : ''}`}
                  onClick={() => handleSelectProject(project)}
                >
                    {selectedProject?.project_id === project.project_id && (
                      <div className={styles.selectionIndicator}>
                        <CheckOutlined />
                      </div>
                    )}
                      <div className={styles.cardHeader}>
                        <div className={styles.statusChip} style={{ color: getStatusColor(project.status), background: `${getStatusColor(project.status)}15` }}>
                          <div className={styles.statusDot} />
                          {((project.status && project.status !== 'unknown') ? project.status : "active").toUpperCase()}
                        </div>
                        <div className={styles.cardActions}>
                          {/* Sync button for Isometric-linked projects */}
                          {projectMappings[String(project.project_id)] && (
                            <Tooltip title="Sync latest data from Isometric sandbox">
                              <Button 
                                type="text" 
                                className={styles.editButton} 
                                icon={<SyncOutlined spin={syncingProjectId === String(project.project_id)} />}
                                loading={syncingProjectId === String(project.project_id)}
                                onClick={e => { e.stopPropagation(); syncProjectFromIsometric(project); }}
                                style={syncingProjectId === String(project.project_id) ? { color: '#3b82f6' } : { color: '#4f46e5' }}
                              />
                            </Tooltip>
                          )}
                          <Button type="text" className={styles.editButton} icon={<EditOutlined />} onClick={e => { e.stopPropagation(); handleEditProject(project); }} />
                          <Popconfirm title="Delete?" onConfirm={() => handleDeleteProject(String(project.project_id))}>
                            <Button type="text" danger className={styles.deleteButton} icon={<DeleteOutlined />} onClick={e => e.stopPropagation()} />
                          </Popconfirm>
                        </div>
                      </div>

                  <Title level={5} className={styles.cardTitle}>{project.name}</Title>
                  {/* Certify link badge — covers pending_link / linked / manually_linked */}
                  {(() => {
                    const status = project.certify_link_status;
                    const isLinked = status === 'linked' || status === 'manually_linked' || projectMappings[String(project.project_id)];
                    const isPending = status === 'pending_link' && !isLinked;

                    if (isPending) {
                      return (
                        <div style={{ marginBottom: 8 }} onClick={(e) => e.stopPropagation()}>
                          <div style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '3px 10px', borderRadius: 8, marginBottom: 4,
                            background: '#fef3c7', border: '1px solid #fcd34d',
                            fontSize: 11, fontWeight: 600, color: '#92400e',
                          }}>
                            <ClockCircleOutlined style={{ fontSize: 12 }} />
                            Awaiting Certify link
                          </div>
                          <div style={{ marginTop: 2 }}>
                            <Button
                              type="link"
                              size="small"
                              style={{ padding: 0, height: 'auto', fontSize: 11, color: '#4f46e5', fontWeight: 600 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                const payload = (() => {
                                  const p = project.certify_pending_payload;
                                  if (!p) return null;
                                  return typeof p === 'string' ? JSON.parse(p) : p;
                                })();
                                setReopenHandoff({
                                  open: true,
                                  localProjectId: String(project.project_id),
                                  deepLink: payload?.deepLink || null,
                                  clipboardPayload: payload?.clipboardPayload || null,
                                });
                              }}
                            >
                              Paste Certify ID / reopen handoff
                            </Button>
                          </div>
                        </div>
                      );
                    }

                    if (isLinked) {
                      let meta: any = {};
                      try { meta = typeof project.metadata === 'string' ? JSON.parse(project.metadata) : (project.metadata || {}); } catch { meta = {}; }
                      const lastSynced = meta.last_synced_at;
                      const pathway = meta.isometric_pathway || project.pathway;
                      const protocol = meta.isometric_protocol_slug || project.protocol_slug;
                      const linkVia = meta.linked_via;
                      const syncedAgo = lastSynced ? (() => {
                        const mins = dayjs().diff(dayjs(lastSynced), 'minute');
                        if (mins < 1) return 'just now';
                        if (mins < 60) return `${mins}m ago`;
                        const hrs = Math.floor(mins / 60);
                        if (hrs < 24) return `${hrs}h ago`;
                        return dayjs(lastSynced).format('MMM D HH:mm');
                      })() : null;
                      return (
                        <div style={{ marginBottom: 8 }}>
                          <div style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '3px 10px', borderRadius: 8, marginBottom: 4,
                            background: 'linear-gradient(135deg, #eff6ff, #f0f0ff)',
                            border: '1px solid #c7d2fe', fontSize: 11, fontWeight: 600, color: '#4f46e5',
                          }}>
                            <GlobalOutlined style={{ fontSize: 12 }} />
                            Isometric {status === 'manually_linked' ? 'Linked (manual)' : 'Linked'}
                            {syncedAgo && (
                              <span style={{ fontWeight: 400, color: '#6366f1', marginLeft: 4 }}>
                                • Synced {syncedAgo}
                              </span>
                            )}
                          </div>
                          {(pathway || protocol) && (
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                              {pathway && <span style={{ marginRight: 8 }}>Pathway: <strong>{String(pathway).replace(/_/g, ' ')}</strong></span>}
                              {protocol && <span>Protocol: <strong>{String(protocol).replace(/-/g, ' ').replace(/_/g, ' ')}</strong></span>}
                            </div>
                          )}
                        </div>
                      );
                    }

                    return null;
                  })()}
                  <Paragraph type="secondary" className={styles.cardDescription} ellipsis={{ rows: 2 }}>{project.description}</Paragraph>
                  <div className={styles.cardDetails}>
                    <div className={styles.detailItem}>
                      <Text className={styles.cardintitle}>Type</Text>
                      <Text strong>{project.project_type}</Text>
                    </div>
                    <div className={styles.detailItem}>
                      <Text className={styles.cardintitle}>Location</Text>
                      <Text strong>{project.location || 'Global'}</Text>
                    </div>
                    <div className={styles.detailItem}>
                      <Text className={styles.cardintitle}>Start Date</Text>
                      <Text strong>{project.start_date ? dayjs(project.start_date).format('MMM D, YYYY') : 'N/A'}</Text>
                    </div>
                    <div className={styles.detailItem}>
                      <Text className={styles.cardintitle}>End Date</Text>
                      <Text strong>{project.end_date ? dayjs(project.end_date).format('MMM D, YYYY') : 'N/A'}</Text>
                    </div>
                  </div>
                </Card>
              </Col>
            ))}
          </Row>
        )}
      </div>

          <div style={{ marginTop: 24 }}>
            {/* For Isometric: show simplified info since sub-projects aren't an Isometric concept */}
            {selectedRegistry?.toLowerCase() === 'isometric' && selectedProject && subprojects.length > 0 ? (
              <div style={{
                padding: '16px 24px', background: '#f0f9ff', borderRadius: 16,
                border: '1px solid #bae6fd', marginBottom: 16,
                display: 'flex', alignItems: 'center', gap: 12,
              }}>
                <CheckCircleOutlined style={{ color: '#0284c7', fontSize: 20 }} />
                <div>
                  <Text style={{ fontWeight: 600, color: '#0369a1' }}>
                    Monitoring unit auto-configured
                  </Text>
                  <br />
                  <Text style={{ fontSize: 12, color: '#64748b' }}>
                    Isometric projects don&apos;t use sub-projects. A default monitoring unit &quot;{subprojects[0]?.name}&quot; has been created for data tracking.
                  </Text>
                </div>
              </div>
            ) : selectedRegistry?.toLowerCase() === 'isometric' && selectedProject && subprojects.length === 0 ? (
              <div style={{
                padding: '16px 24px', background: '#fefce8', borderRadius: 16,
                border: '1px solid #fde68a', marginBottom: 16,
                display: 'flex', alignItems: 'center', gap: 12,
              }}>
                <ExclamationCircleOutlined style={{ color: '#d97706', fontSize: 20 }} />
                <div style={{ flex: 1 }}>
                  <Text style={{ fontWeight: 600, color: '#92400e' }}>
                    No monitoring unit found
                  </Text>
                  <br />
                  <Text style={{ fontSize: 12, color: '#78716c' }}>
                    A default monitoring unit is needed for data tracking. Click to create one.
                  </Text>
                </div>
                <Button 
                  size="small"
                  onClick={async () => {
                    try {
                      const subRes = await PostSubProject({
                        tenant_id: tenantId,
                        project_id: selectedProject.project_id,
                        name: selectedProject.name,
                        description: `Default monitoring unit for ${selectedProject.name}`,
                        subproject_type: 'monitoring',
                        area_hectares: 0,
                        status: 'active',
                      });
                      const subId = subRes?.subproject?.subproject_id || subRes?.subproject_id;
                      if (subId) {
                        const subObj = { subproject_id: subId, project_id: selectedProject.project_id, name: selectedProject.name, status: 'active', subproject_type: 'monitoring' };
                        setSubprojects([subObj as any]);
                        setSelectedSubproject(subObj as any);
                        localStorage.setItem("selectedSubprojectId", String(subId));
                        localStorage.setItem("subprojectname", selectedProject.name);
                        localStorage.setItem("selectedSubproject", JSON.stringify(subObj));
                        messageApi.success('Monitoring unit created!');
                      }
                    } catch (err) {
                      messageApi.error('Failed to create monitoring unit');
                    }
                  }}
                  style={{ borderRadius: 8, fontWeight: 600 }}
                >
                  Create Now
                </Button>
              </div>
            ) : null}

            {/* Standard sub-project section - show fully for non-Isometric, or collapsed for Isometric */}
            {selectedRegistry?.toLowerCase() !== 'isometric' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
              <Title level={4} style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>Assigned Sub Projects: {selectedProject?.name || 'Select a Project'}</Title>
                <Button 
                  className={styles.primaryButton} 
                  icon={<PlusOutlined />} 
                  onClick={handleSubProjectModalOpen}
                  disabled={!selectedProject}
                >
                  Add Sub Project
                </Button>

            </div>
            )}
          
          {selectedRegistry?.toLowerCase() !== 'isometric' && (
          <>
          <div className={styles.subProjectGrid}>
            {subprojects.map(sub => (
              <Card 
                key={sub.subproject_id}
                className={`${styles.projectCard} ${styles.subProjectCard} ${selectedSubproject?.subproject_id === sub.subproject_id ? styles.selectedCard : ''}`}
                onClick={() => handleSelectSubproject(sub)}
              >
                {selectedSubproject?.subproject_id === sub.subproject_id && (
                  <div className={styles.selectionIndicator}>
                    <CheckOutlined />
                  </div>
                )}
                <div className={styles.cardHeader} style={{ position: 'absolute', top: 12, right: 12, zIndex: 5 }}>
                  <div className={styles.cardActions}>
                    <Button type="text" size="small" className={styles.editButton} icon={<EditOutlined />} onClick={e => { e.stopPropagation(); handleEditSubproject(sub); }} />
                    <Popconfirm title="Delete?" onConfirm={() => handleDeleteSubproject(String(sub.subproject_id))}>
                      <Button type="text" size="small" danger className={styles.deleteButton} icon={<DeleteOutlined />} onClick={e => e.stopPropagation()} />
                    </Popconfirm>
                  </div>
                </div>
                <div className={styles.subProjectContent}>
                  <div className={styles.subProjectIcon}>
                    <ClusterOutlined />
                  </div>
                  <Text className={styles.subProjectName}>{sub.name}</Text>
                  <Text className={styles.subProjectType}>{sub.subproject_type}</Text>
                </div>
              </Card>
            ))}
          </div>

          {subprojects.length === 0 && selectedProject && (
            <div style={{ padding: '40px', background: '#f8fafc', borderRadius: 20, width: '100%', textAlign: 'center', border: '1px dashed #e2e8f0' }}>
              <Text type="secondary">No sub projects assigned yet. Click &quot;Add Sub Project&quot; to begin segmenting this project.</Text>
            </div>
          )}
          
          {!selectedProject && (
            <div style={{ padding: '40px', background: '#f8fafc', borderRadius: 20, width: '100%', textAlign: 'center', border: '1px solid #f1f5f9' }}>
              <Text type="secondary" style={{ fontStyle: 'italic' }}>Select a project from the ecosystem above to view its assigned sub-projects.</Text>
            </div>
          )}
          </>
          )}
        </div>

      {/* Redesigned Project Modal with Horizontal Steps */}
        <Modal
          open={isProjectModalVisible}
          onCancel={handleProjectModalCancel}
          footer={null}
          width={1000}
            className={styles.modernModal}
            destroyOnHidden
            centered
          >
        <div className={styles.modalLayoutHorizontal}>
          {/* Header */}
          <div className={styles.modalTopBar}>
            <div className={styles.topBarInfo}>
              <div className={styles.sidebarIcon}>
                <SafetyOutlined />
              </div>
              <div className={styles.sidebarTitleGroup}>
                <h2>{editingProject ? 'Update Project' : 'New Project'}</h2>
                <p>WIZARD SETUP</p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <Button onClick={handleProjectModalCancel} className={styles.discardBtn}>Cancel</Button>
              {currentStep < 2 ? (
                <Button type="primary" onClick={handleNext} className={styles.continueBtn} style={{ height: 48 }}>
                  Next Step <ArrowRightOutlined />
                </Button>
              ) : (
                <Button type="primary" onClick={() => projectForm.submit()} loading={isSubmitting} className={styles.continueBtn} style={{ height: 48 }}>
                  {editingProject ? 'Sync Changes' : 'Initialize Project'} <RocketOutlined />
                </Button>
              )}
            </div>
          </div>

          {/* Horizontal Steps */}
          <div className={styles.horizontalSteps}>
            <Steps
              current={currentStep}
              size="small"
                items={[
                  { title: 'General Settings' },
                  { title: 'Geography & Time' },
                  { title: 'Impact Metrics' },
                ]}
            />
          </div>

          {/* Main Content */}
          <div className={styles.modalMainContent}>
            <div className={styles.formContentWrapper} style={{ paddingTop: 40 }}>
              <Form 
                form={projectForm} 
                layout="vertical" 
                onFinish={onFinish}
                preserve={true}
                className={styles.redesignedProjectForm}
              >
                {currentStep === 0 && (
                    <div className={styles.stepContent}>
                      <Row gutter={40}>
                        <Col span={12}>
                          <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                            <h4>PROJECT IDENTITY</h4>
                          </div>
                          <Form.Item name="name" label={<span className={styles.fieldLabel}>PROJECT TITLE <span className={styles.requiredStar}>*</span></span>} rules={[{required: true}]}>
                            <Input placeholder="e.g., Amazon Reforestation 2026" />
                          </Form.Item>
                          <Text className={styles.fieldDescription}>This name will be visible to all stakeholders assigned to this project.</Text>
                        </Col>
                        <Col span={12}>
                          <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                            <h4>CLASSIFICATION</h4>
                          </div>
                            <Form.Item name="project_type" label={<span className={styles.fieldLabel}>CATEGORY <span className={styles.requiredStar}>*</span></span>} rules={[{required: true}]}>
                              <Select placeholder="Select type">
                                <Option value="Nature Based Solutions">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    Nature Based Solutions
                                  </div>
                                </Option>
                                <Option value="Energy Transition">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    Energy Transition
                                  </div>
                                </Option>
                                <Option value="Industrial Efficiency">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    Industrial Efficiency
                                  </div>
                                </Option>
                                <Option value="Carbon Capture">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    Carbon Capture
                                  </div>
                                </Option>
                              </Select>
                            </Form.Item>
                            <Form.Item name="status" label={<span className={styles.fieldLabel}>INITIAL STATUS</span>} initialValue="active">
                              <Select>
                                <Option value="active">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    Active Operational
                                  </div>
                                </Option>
                                <Option value="pending">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    Under Development
                                  </div>
                                </Option>
                                <Option value="archived">
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    Retired/Archived
                                  </div>
                                </Option>
                              </Select>
                            </Form.Item>
                            {/* Isometric Project ID - only shown for Isometric registry */}
                            {selectedRegistry?.toLowerCase() === 'isometric' && (
                              <Form.Item name="isometric_project_id" label={<span className={styles.fieldLabel}>ISOMETRIC PROJECT ID</span>}>
                                <Input placeholder="e.g., prj_abc123 (from Isometric)" />
                              </Form.Item>
                            )}
                        </Col>
                      </Row>

                      <div className={styles.formSectionHeader}>
                        <h4>EXECUTIVE SUMMARY</h4>
                      </div>
                      <Form.Item name="description" rules={[{required: true}]}>
                        <Input.TextArea placeholder="Provide a high-level summary of objectives and methodology..." rows={4} />
                      </Form.Item>

                      <div className={styles.formSectionHeader}>
                        <h4>ENVIRONMENT</h4>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 14,
                          padding: "14px 18px",
                          border: "1.5px solid #fdba74",
                          borderRadius: 14,
                          background:
                            "linear-gradient(90deg, #fff7ed, #ffedd5)",
                          marginBottom: 16,
                        }}
                      >
                        <Form.Item
                          name="is_sandbox"
                          valuePropName="checked"
                          initialValue={false}
                          noStyle
                        >
                          <Switch />
                        </Form.Item>
                        <div style={{ flex: 1 }}>
                          <Text strong style={{ color: "#9a3412", fontSize: 13 }}>
                            Sandbox / Test project
                          </Text>
                          <br />
                          <Text style={{ fontSize: 11, color: "#7c2d12" }}>
                            Flags this project as a test harness. Unlocks
                            Sandbox Admin Controls (self-approve lifecycle
                            stages) and marks any issued credits as Isometric
                            sandbox credits — <strong>not</strong> tradable VCM
                            credits. Leave off for production projects.
                          </Text>
                        </div>
                      </div>
                    </div>
                )}

                {currentStep === 1 && (
                  <div className={styles.stepContent}>
                    <Row gutter={40}>
                      <Col span={12}>
                        <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                          <h4>TIMELINE</h4>
                        </div>
                        <Form.Item name="start_date" label={<span className={styles.fieldLabel}>Launch Date</span>}>
                          <DatePicker style={{ width: '100%' }} />
                        </Form.Item>
                          <Form.Item name="end_date" label={<span className={styles.fieldLabel}>End Date</span>}>
                          <DatePicker style={{ width: '100%' }} />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                          <h4>LOCATION MAPPING</h4>
                        </div>
                        <Form.Item name="location" label={<span className={styles.fieldLabel}>Primary Territory</span>}>
                          <Input placeholder="Country / Region" />
                        </Form.Item>
                        <Form.Item name="coordinates" label={<span className={styles.fieldLabel}>GPS Anchors</span>}>
                          <Input placeholder="Lat, Long" />
                        </Form.Item>
                      </Col>
                    </Row>
                  </div>
                )}

                {currentStep === 2 && (
                  <div className={styles.stepContent}>
                    <Row gutter={40}>
                      <Col span={12}>
                        <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                          <h4>PERFORMANCE TARGETS</h4>
                        </div>
                        <Form.Item name="expected_carbon_reduction" label={<span className={styles.fieldLabel}>Annual Abatement Target (tCO2e)</span>}>
                          <InputNumber style={{ width: '100%' }} placeholder="e.g. 50000" />
                        </Form.Item>

                          <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                            <h4>TECHNICAL PARAMETERS</h4>
                          </div>
                        <Form.Item name="metadata" label={<span className={styles.fieldLabel}>Configuration Schema (JSON) — optional</span>}>
                          <Input.TextArea rows={6} placeholder='{"standard": "VCS", "vintage": 2024, "methodology": "VM0042"}' />
                        </Form.Item>
                      </Col>
                    </Row>
                  </div>
                )}
              </Form>
            </div>

            <div className={styles.modalFooterActions}>
              <div className={styles.actionGroup}>
                {currentStep > 0 && (
                  <Button type="link" htmlType="button" onClick={() => setCurrentStep(prev => prev - 1)} className={styles.backBtn}>
                    <ArrowLeftOutlined /> Previous Step
                  </Button>
                )}
              </div>
              <div className={styles.actionGroup}>
                <Text type="secondary" style={{ fontSize: 12 }}>All changes are auto-saved to draft</Text>
              </div>
            </div>
          </div>
        </div>
      </Modal>

      {/* Redesigned Sub Project Modal (Horizontal Layout) */}
      <Modal
        open={isSubProjectModalVisible}
        onCancel={handleSubProjectModalCancel}
        footer={null}
        width={900}
        className={styles.modernModal}
        destroyOnHidden
        centered
      >
        <div className={styles.modalLayoutHorizontal}>
          {/* Header */}
          <div className={styles.modalTopBar} style={{ background: '#eff6ff' }}>
            <div className={styles.topBarInfo}>
              <div className={styles.sidebarIcon} style={{ background: '#3b82f6', boxShadow: '0 10px 15px -3px rgba(59, 130, 246, 0.3)' }}>
                <DeploymentUnitOutlined />
              </div>
                <div className={styles.sidebarTitleGroup}>
                  <h2 style={{ color: '#1e40af' }}>{editingSubproject ? 'Edit Sub Project' : 'Add Sub Project'}</h2>
                  <p style={{ color: '#3b82f6' }}>SUB-UNIT CONFIGURATION</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <Button onClick={handleSubProjectModalCancel} className={styles.discardBtn}>Discard</Button>
                <Button type="primary" onClick={() => subProjectForm.submit()} className={styles.continueBtn} style={{ background: '#3b82f6', height: 48 }}>
                  {editingSubproject ? 'Save Sub Project' : 'Add Sub Project'} <CheckOutlined />
                </Button>
              </div>
            </div>

            <div className={styles.modalMainContent}>
              <div className={styles.formContentWrapper} style={{ paddingTop: 40 }}>
                <Form 
                  form={subProjectForm} 
                  layout="vertical" 
                  onFinish={subFormOnFinish} 
                  className={styles.redesignedProjectForm}
                >
                  <Row gutter={40}>
                    <Col span={12}>
                      <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                        <h4>RELATIONSHIP</h4>
                      </div>
                          <Form.Item 
                            name="projectName" 
                            label={<span className={styles.fieldLabel}>PARENT INITIATIVE</span>} 
                            rules={[{required: true}]}
                          >
                            <Select placeholder="Select parent project">
                              {projects.map(p => (
                                <Option key={p.project_id} value={p.project_id}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                    {p.name}
                                  </div>
                                </Option>
                              ))}
                            </Select>
                          </Form.Item>
...
                        <Form.Item 
                          name="subStatus" 
                          initialValue="active"
                        >
                          <Select>
                            <Option value="active">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                Active Monitoring
                              </div>
                            </Option>
                            <Option value="pending">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                Awaiting Activation
                              </div>
                            </Option>
                            <Option value="archived">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                Historical Data Only
                              </div>
                            </Option>
                          </Select>
                        </Form.Item>
                      </Col>

                      <Col span={12}>
                        <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                          <h4>SPECIFICATIONS</h4>
                        </div>
                        <Form.Item name="subproject_type" label={<span className={styles.fieldLabel}>CLASSIFICATION</span>}>
                          <Select placeholder="Select type">
                            <Option value="monitoring">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                Monitoring Zone
                              </div>
                            </Option>
                            <Option value="control">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                Control Group
                              </div>
                            </Option>
                            <Option value="afforestation">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                Afforestation
                              </div>
                            </Option>
                            <Option value="storage">
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#f97316' }} />
                                Compression & Storage
                              </div>
                            </Option>
                          </Select>
                        </Form.Item>

                      <div className={styles.formSectionHeader}>
                        <h4>SUB PROJECT IDENTITY</h4>
                      </div>
                        <Form.Item 
                          name="subProjectName" 
                          label={<span className={styles.fieldLabel}>UNIT NAME <span className={styles.requiredStar}>*</span></span>} 
                          rules={[{required: true}]}
                        >
                        <Input placeholder="e.g. North Ridge Sector" />
                      </Form.Item>

                    </Col>

                    <Col span={12}>
                      <div className={styles.formSectionHeader} style={{ border: 'none', paddingTop: 0, marginTop: 0 }}>
                        <h4>SPECIFICATIONS</h4>
                      </div>
                      <Form.Item name="subproject_type" label={<span className={styles.fieldLabel}>CLASSIFICATION</span>}>
                        <Select placeholder="Select type">
                          <Option value="monitoring">Monitoring Zone</Option>
                          <Option value="control">Control Group</Option>
                          <Option value="afforestation">Afforestation</Option>
                          <Option value="storage">Compression & Storage</Option>
                        </Select>
                      </Form.Item>
                      <Form.Item name="area_hectares" label={<span className={styles.fieldLabel}>SPATIAL AREA (HA)</span>}>
                        <InputNumber style={{ width: '100%' }} placeholder="0.00" />
                      </Form.Item>

                      <div className={styles.formSectionHeader}>
                        <h4>TECHNICAL DESCRIPTION</h4>
                      </div>
                      <Form.Item name="subDescription">
                        <Input.TextArea placeholder="Technical details about this specific sub project..." rows={4} />
                      </Form.Item>
                    </Col>
                  </Row>
                </Form>
              </div>
              
              <div className={styles.modalFooterActions} style={{ background: '#f8fafc', padding: '16px 48px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <InfoCircleOutlined style={{ color: '#3b82f6' }} />
                  <Text type="secondary" style={{ fontSize: 12 }}>Sub projects segment large projects into verifiable monitoring units for precision.</Text>
                </div>
              </div>
            </div>
          </div>
        </Modal>

        {/* === Isometric Project Configuration === */}
        {/* Isometric Project Configuration removed — pathway/protocol/LCA method were not consumed
            by any other component, and dates are auto-synced from Isometric in the Data Ingestion step. */}

        <div style={{ textAlign: "center", marginTop: 24, marginBottom: 16 }}>
          <Button 
            type="primary" 
            className={registryStyles.continueButton}
            onClick={() => {
              const isIsometric = selectedRegistry?.toLowerCase() === 'isometric';
              if (selectedProject && (selectedSubproject || isIsometric)) {
                // For Isometric: if no sub-project is selected but project has sub-projects, auto-select first one
                if (isIsometric && !selectedSubproject && subprojects.length > 0) {
                  const firstSub = subprojects[0];
                  setSelectedSubproject(firstSub);
                  localStorage.setItem("selectedSubprojectId", String(firstSub.subproject_id));
                  localStorage.setItem("subprojectname", firstSub.name);
                  localStorage.setItem("selectedSubproject", JSON.stringify(firstSub));
                }
                setCurrent(2);
              } else {
                messageApi.warning(isIsometric 
                  ? "Please select or import a project first" 
                  : "Please select a project and sub project first"
                );
              }
            }}
          >
            {selectedRegistry?.toLowerCase() === 'isometric' ? 'Proceed to Carbon Accounting' : 'Proceed to Data Mapping'} <ArrowRightOutlined />
          </Button>
        </div>

      {/* ================================================================== */}
      {/* ISOMETRIC IMPORT MODAL                                              */}
      {/* ================================================================== */}
      <Modal
        open={isImportModalVisible}
        onCancel={() => { setIsImportModalVisible(false); setIsometricSearchTerm(''); }}
        footer={null}
        width={1100}
        centered
        destroyOnHidden
        title={null}
        closable={false}
      >
        <div style={{ padding: 0 }}>
          {/* Header */}
          <div style={{
            background: 'linear-gradient(135deg, #1e3a5f 0%, #3b82f6 50%, #8b5cf6 100%)',
            padding: '24px 32px', borderRadius: '8px 8px 0 0', margin: '-20px -24px 0 -24px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{
                  width: 48, height: 48, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: 'rgba(255,255,255,0.2)', backdropFilter: 'blur(10px)', fontSize: 24, color: '#fff',
                }}>
                  <GlobalOutlined />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>Import from Isometric</h2>
                  <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.75)' }}>
                    Select a project from Isometric to link with your MinRV platform
                  </p>
                </div>
              </div>
              <Button 
                onClick={() => { setIsImportModalVisible(false); setIsometricSearchTerm(''); }}
                style={{ color: '#fff', border: '1px solid rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.1)', borderRadius: 10 }}
              >
                <CloseOutlined /> Close
              </Button>
            </div>
          </div>

          {/* Search & Info */}
          <div style={{ padding: '20px 8px 0 8px' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16 }}>
              <Input
                prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                placeholder="Search by name, ID, pathway, supplier..."
                value={isometricSearchTerm}
                onChange={e => setIsometricSearchTerm(e.target.value)}
                style={{ flex: 1, borderRadius: 10, height: 42 }}
                allowClear
              />
              <Button 
                onClick={fetchIsometricProjects} 
                loading={isometricLoading}
                icon={<LoadingOutlined spin={isometricLoading} />}
                style={{ height: 42, borderRadius: 10 }}
              >
                Refresh
              </Button>
              <Badge count={filteredIsometricProjects.length} style={{ backgroundColor: '#3b82f6' }}>
                <Text style={{ fontSize: 13, color: '#64748b', padding: '0 8px' }}>projects</Text>
              </Badge>
            </div>

            <div style={{
              padding: '10px 14px', borderRadius: 10, marginBottom: 16,
              background: '#f0f9ff', border: '1px solid #bae6fd', display: 'flex', alignItems: 'center', gap: 10,
            }}>
              <InfoCircleOutlined style={{ color: '#0284c7', fontSize: 16 }} />
              <Text style={{ fontSize: 12, color: '#0369a1' }}>
                Projects marked <strong>Certify</strong> are your own organization&apos;s projects where you can submit dMRV data. 
                <strong> Registry</strong> projects are visible on the public registry.
                Projects already imported are marked accordingly.
              </Text>
            </div>
          </div>

          {/* Project List */}
          <div style={{ maxHeight: 480, overflowY: 'auto', padding: '0 8px 8px 8px' }}>
            {isometricLoading ? (
              <div style={{ textAlign: 'center', padding: 60 }}>
                <LoadingOutlined style={{ fontSize: 36, color: '#3b82f6' }} spin />
                <div style={{ marginTop: 16, color: '#64748b', fontWeight: 500 }}>Fetching projects from Isometric...</div>
              </div>
            ) : filteredIsometricProjects.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 60, color: '#94a3b8' }}>
                <GlobalOutlined style={{ fontSize: 40, marginBottom: 12, opacity: 0.4 }} />
                <div style={{ fontWeight: 600 }}>No projects found</div>
                <div style={{ fontSize: 13, marginTop: 4 }}>
                  {isometricSearchTerm ? 'Try a different search term' : 'No projects available on your Isometric account'}
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {filteredIsometricProjects.map((isoProject: any) => {
                  const imported = isAlreadyImported(isoProject.id);
                  const isOwn = isoProject._source === 'certify';
                  const statusColors: Record<string, string> = {
                    draft: '#f59e0b',
                    under_validation: '#6366f1',
                    validated: '#10b981',
                    verified: '#059669',
                    validation_unsuccessful: '#ef4444',
                  };
                  const statusColor = statusColors[isoProject.status] || '#94a3b8';

                  return (
                    <div
                      key={isoProject.id}
                      style={{
                        border: imported ? '1.5px solid #c7d2fe' : '1.5px solid #e2e8f0',
                        borderRadius: 14, padding: '16px 20px',
                        background: imported ? '#fafbff' : '#fff',
                        transition: 'all 0.2s',
                        opacity: imported ? 0.75 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ flex: 1 }}>
                          {/* Row 1: Name + Badges */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                            <Text style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                              {isoProject.name}
                            </Text>
                            {isOwn && (
                              <span style={{
                                padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 700,
                                background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0',
                              }}>
                                YOUR PROJECT
                              </span>
                            )}
                            <span style={{
                              padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 700,
                              background: `${statusColor}15`, color: statusColor, border: `1px solid ${statusColor}40`,
                              textTransform: 'uppercase',
                            }}>
                              {(isoProject.status || 'unknown').replace(/_/g, ' ')}
                            </span>
                            {imported && (
                              <span style={{
                                padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 700,
                                background: '#eff6ff', color: '#3b82f6', border: '1px solid #93c5fd',
                              }}>
                                ALREADY IMPORTED
                              </span>
                            )}
                          </div>

                          {/* Row 2: Details */}
                          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginBottom: 4 }}>
                            <Text style={{ fontSize: 11, color: '#64748b' }}>
                              <strong>ID:</strong> {isoProject.id}
                            </Text>
                            {isoProject.short_code && (
                              <Text style={{ fontSize: 11, color: '#64748b' }}>
                                <strong>Code:</strong> {isoProject.short_code}
                              </Text>
                            )}
                            {isoProject.pathway && (
                              <Text style={{ fontSize: 11, color: '#64748b' }}>
                                <strong>Pathway:</strong> {isoProject.pathway.replace(/_/g, ' ')}
                              </Text>
                            )}
                            {isoProject.country_code && (
                              <Text style={{ fontSize: 11, color: '#64748b' }}>
                                <strong>Country:</strong> {isoProject.location?.country_name || isoProject.country_code}
                              </Text>
                            )}
                            {isoProject.supplier?.organisation?.name && (
                              <Text style={{ fontSize: 11, color: '#64748b' }}>
                                <strong>Supplier:</strong> {isoProject.supplier.organisation.name}
                              </Text>
                            )}
                          </div>

                          {/* Row 3: Credits info */}
                          {(isoProject.issued_credits_total?.credits > 0 || isoProject.retired_credits_total?.credits > 0) && (
                            <div style={{ display: 'flex', gap: 16, marginTop: 4 }}>
                              <Text style={{ fontSize: 11, color: '#059669', fontWeight: 600 }}>
                                Issued: {isoProject.issued_credits_total?.credits?.toLocaleString() || 0} credits
                              </Text>
                              <Text style={{ fontSize: 11, color: '#6366f1', fontWeight: 600 }}>
                                Retired: {isoProject.retired_credits_total?.credits?.toLocaleString() || 0} credits
                              </Text>
                            </div>
                          )}
                        </div>

                        {/* Action Button */}
                        <div style={{ marginLeft: 16, flexShrink: 0 }}>
                          {imported ? (
                            <Button disabled style={{ borderRadius: 10, height: 38 }}>
                              <CheckCircleOutlined /> Imported
                            </Button>
                          ) : (
                            <Button
                              type="primary"
                              loading={importingProjectId === isoProject.id}
                              onClick={() => handleImportIsometricProject(isoProject)}
                              style={{
                                borderRadius: 10, height: 38, fontWeight: 600,
                                background: isOwn 
                                  ? 'linear-gradient(135deg, #059669, #10b981)' 
                                  : 'linear-gradient(135deg, #3b82f6, #6366f1)',
                                border: 'none',
                              }}
                            >
                              <PlusOutlined /> {isOwn ? 'Import & Link' : 'Import'}
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Isometric URL */}
                      {isoProject.short_code && (
                        <div style={{ marginTop: 6 }}>
                          <span style={{ fontSize: 11, color: '#6366f1' }}>
                            ID: {isoProject.short_code}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* ----------------------------------------------------------------
          Isometric-mirrored "Create new project" wizard. Independent of
          the legacy 3-step modal above (which is still used for Edit).
          --------------------------------------------------------------- */}
      <CreateProjectWizard
        open={isWizardOpen}
        tenantId={tenantId}
        isSandbox
        onClose={() => setIsWizardOpen(false)}
        onCreated={() => { void fetchProjects(); }}
        onLinked={() => { void fetchProjects(); }}
      />

      {/* Reopen handoff modal — when a card's "Paste Certify ID" pill is
          clicked, we re-render the same handoff UI without forcing the
          user back through the wizard. */}
      <CertifyHandoffModal
        open={reopenHandoff.open}
        localProjectId={reopenHandoff.localProjectId}
        deepLink={reopenHandoff.deepLink}
        clipboardPayload={reopenHandoff.clipboardPayload}
        onClose={() => setReopenHandoff({ open: false, localProjectId: null, deepLink: null, clipboardPayload: null })}
        onLinked={() => { void fetchProjects(); }}
      />
    </div>
  );
};

export default ProjectForm;
