"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useAppContext } from "../../../context/AppContext";
import {
  Card,
  Steps,
  Button,
  Table,
  Tag,
  Alert,
  Space,
  Typography,
  Spin,
  message,
  Descriptions,
  Divider,
  Progress,
  Row,
  Col,
  Badge,
  Empty,
  Tooltip,
  Checkbox,
  Upload,
  Input,
  Modal,
  Collapse,
} from "antd";
import type { UploadFile } from "antd";
import AIVerificationPreCheck from "../AIPreCheck/AIVerificationPreCheck";
import {
  CloudUploadOutlined,
  UploadOutlined,
  FileAddOutlined,
  BuildOutlined,
  ExperimentOutlined,
  AuditOutlined,
  SendOutlined,
  CheckCircleOutlined,
  LoadingOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  RightOutlined,
  InfoCircleOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  FileProtectOutlined,
  ToolOutlined,
  EnvironmentOutlined,
  DatabaseOutlined,
  FileDoneOutlined,
  LinkOutlined,
  EyeOutlined,
  BarChartOutlined,
  GlobalOutlined,
  ArrowLeftOutlined,
  FileTextOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import {
  createIsometricSource,
  createIsometricDatapoint,
  getIsometricComponentBlueprints,
  createIsometricComponent,
  getIsometricRemovalTemplates,
  getIsometricRemovalTemplateDetail,
  createIsometricRemoval,
  updateIsometricRemovalComponents,
  createIsometricGhgStatement,
  submitIsometricGhgStatement,
  getIsometricGhgStatements,
  getIsometricCertifyProjects,
  createIsometricGhgStatementComponent,
  getLCASyncStatus,
  getIsometricSourceUploadUrl,
  getIsometricSources,
  getIsometricMonitoringRequirements,
  getIsometricCertifyProject,
  saveUserState,
  restoreStateFromBackend,
} from "../../services/api/isometricAPI";
import {
  getVVBReadiness,
  getSandboxStatus,
  sandboxAdvance,
  sandboxQueueAttribution,
  type VVBReadinessResponse,
  type LifecycleStage,
} from "../../services/api/parityAPI";
import apiClient from "../../services/schema";

const { Title, Text, Paragraph } = Typography;

// ============================================================================
// dMRV COMPLIANCE CHECKLIST — Isometric Certify Requirements
// Based on Isometric Standard & ISO 27914
// ============================================================================
interface ChecklistItem {
  id: string;
  category: string;
  requirement: string;
  description: string;
  icon: React.ReactNode;
  autoCheck: (params: any[], projectInfo: any) => boolean;
  critical: boolean; // If true, blocks submission
}

const DMRV_CHECKLIST: ChecklistItem[] = [
  {
    id: "monitoring_data",
    category: "Monitoring Data",
    requirement: "Continuous Monitoring Data (m_fluid)",
    description: "CO2 flow rate data from calibrated mass flow meters uploaded and validated",
    icon: <DatabaseOutlined />,
    autoCheck: (params) => params.some(p => (p.PARAMETER || p.parameter) === "m_fluid" && parseFloat(p.VALUE || p.value) > 0),
    critical: true,
  },
  {
    id: "co2_concentration",
    category: "Monitoring Data",
    requirement: "CO2 Concentration Verified",
    description: "Mean CO2 concentration in injection stream measured (C_mean_inj or co2_purity)",
    icon: <ExperimentOutlined />,
    autoCheck: (params) => {
      const names = ["C_mean_inj", "co2_purity", "F_CO2", "co2_concentration"];
      return params.some(p => names.includes(p.PARAMETER || p.parameter) && parseFloat(p.VALUE || p.value) > 0);
    },
    critical: false,
  },
  {
    id: "lca_complete",
    category: "LCA & Emissions",
    requirement: "Lifecycle Assessment Complete",
    description: "All project lifecycle emissions documented (energy, transport, embodied, leakage)",
    icon: <EnvironmentOutlined />,
    autoCheck: (params) => {
      const lcaRows = params.filter(p => (p.SOURCE || p.source || "").toUpperCase() === "LCA_CALCULATION");
      return lcaRows.length > 0;
    },
    critical: true,
  },
  {
    id: "net_removal_positive",
    category: "LCA & Emissions",
    requirement: "Net CO2 Removal > 0",
    description: "Project demonstrates positive net carbon removal after all emissions deducted",
    icon: <CheckCircleOutlined />,
    autoCheck: (params) => {
      const ncr = params.find(p => (p.PARAMETER || p.parameter) === "net_co2_removal");
      return ncr ? parseFloat(ncr.VALUE || ncr.value) > 0 : false;
    },
    critical: true,
  },
  {
    id: "storage_permit",
    category: "Compliance & Permits",
    requirement: "Storage Site Permit",
    description: "Valid geological storage or mineralization site permit on file",
    icon: <FileProtectOutlined />,
    autoCheck: (params) => {
      return params.some(p => (p.PARAMETER || p.parameter) === "storage_permit_number" && (p.VALUE || p.value));
    },
    critical: false,
  },
  {
    id: "calibration_records",
    category: "Quality Assurance",
    requirement: "Sensor Calibration Records",
    description: "Flow meters, concentration sensors calibrated within required frequency (quarterly/monthly per ISO 27914)",
    icon: <ToolOutlined />,
    autoCheck: () => false, // Manual check - user must confirm
    critical: false,
  },
  {
    id: "uncertainty_assessment",
    category: "Quality Assurance",
    requirement: "Measurement Uncertainty Assessment",
    description: "Uncertainty analysis for all key measurements (±2% for mass flow, ±1% for concentration)",
    icon: <SafetyCertificateOutlined />,
    autoCheck: (params) => {
      return params.some(p => ["measurement_error", "overall_uncertainty"].includes(p.PARAMETER || p.parameter) && (p.VALUE || p.value));
    },
    critical: false,
  },
  {
    id: "monitoring_period",
    category: "Reporting Period",
    requirement: "Monitoring Period Defined",
    description: "Start and end dates for the reporting/monitoring period are set",
    icon: <FileDoneOutlined />,
    autoCheck: (_params, projectInfo) => {
      return !!(projectInfo.startDate && projectInfo.endDate);
    },
    critical: true,
  },
];

interface SubmissionStep {
  key: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  status: "wait" | "process" | "finish" | "error" | "warning";
  result?: any;
  error?: string;
}

const IsometricSubmission: React.FC = () => {
  const { setCurrent } = useAppContext();
  const [currentStep, setCurrentStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [steps, setSteps] = useState<SubmissionStep[]>([
    { key: "datapoints", title: "Create Datapoints", description: "Submit measurement values", icon: <BuildOutlined />, status: "wait" },
    { key: "ghg_statement", title: "GHG Statement", description: "Reporting period bundle", icon: <CloudUploadOutlined />, status: "wait" },
    { key: "removals", title: "Create Removal", description: "Net CO2 removal entry", icon: <AuditOutlined />, status: "wait" },
    { key: "components", title: "Emission Components", description: "LCA & monitoring emissions linked to GHG statement", icon: <ExperimentOutlined />, status: "wait" },
    { key: "submit", title: "Submit", description: "Send for verification", icon: <SendOutlined />, status: "wait" },
  ]);

  const [localParams, setLocalParams] = useState<any[]>([]);
  const [certifyProjects, setCertifyProjects] = useState<any[]>([]);
  const [selectedCertifyProject, setSelectedCertifyProject] = useState<string | null>(null);
  const [blueprints, setBlueprints] = useState<any[]>([]);
  const [removalTemplates, setRemovalTemplates] = useState<any[]>([]);
  const [ghgStatements, setGhgStatements] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [createdSourceIds, setCreatedSourceIds] = useState<string[]>([]);
  const [createdDatapointIds, setCreatedDatapointIds] = useState<string[]>([]);
  const [createdComponentIds, setCreatedComponentIds] = useState<string[]>([]);
  const [createdRemovalId, setCreatedRemovalId] = useState<string | null>(null);
  const [createdStatementId, setCreatedStatementId] = useState<string | null>(null);

  // Checklist manual overrides (for items that can't be auto-checked)
  const [manualChecks, setManualChecks] = useState<Record<string, boolean>>({});

  // Project info
  const [projectInfo, setProjectInfo] = useState<any>({});

  // LCA emission entries loaded separately with full category info
  const [lcaEntries, setLcaEntries] = useState<any[]>([]);

  // Source document upload state
  const [sourceDocFiles, setSourceDocFiles] = useState<UploadFile[]>([]);
  const [uploadingSources, setUploadingSources] = useState(false);
  const [uploadedDocs, setUploadedDocs] = useState<{ name: string; sourceId: string }[]>([]);

  // User-provided report URL (for verifier access)
  const [reportUrl, setReportUrl] = useState<string>("");

  // Retry submit state
  const [retryingSubmit, setRetryingSubmit] = useState(false);

  // ── Project Readiness ──
  const [projectReadiness, setProjectReadiness] = useState<{ requirements: any[]; projectDetail: any; loading: boolean }>({ requirements: [], projectDetail: null, loading: true });

  // ── MinRV-local VVB readiness (merges Certify project.verifier with the
  //    local vvb_engagements table so self-attestations are honoured) ──
  const [vvbReadiness, setVvbReadiness] = useState<VVBReadinessResponse | null>(null);

  // ── Sandbox status for this project ──
  const [sandboxState, setSandboxState] = useState<{ isSandbox: boolean; stage: LifecycleStage | null }>({ isSandbox: false, stage: null });
  const [advancingStage, setAdvancingStage] = useState<string | null>(null);

  // ── Verification Tracking ──
  const [verificationStatements, setVerificationStatements] = useState<any[]>([]);
  const [verificationLoading, setVerificationLoading] = useState(true);

  useEffect(() => {
    if (!selectedCertifyProject) return;
    let cancelled = false;
    const fetchStatements = async () => {
      setVerificationLoading(true);
      try {
        const res = await getIsometricGhgStatements({ project_id: selectedCertifyProject });
        if (!cancelled) {
          const nodes = res?.data?.nodes ?? res?.nodes ?? (Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : []);
          setVerificationStatements(nodes);
        }
      } catch {
        if (!cancelled) setVerificationStatements([]);
      } finally {
        if (!cancelled) setVerificationLoading(false);
      }
    };
    fetchStatements();
    return () => { cancelled = true; };
  }, [selectedCertifyProject]);

  useEffect(() => {
    if (!selectedCertifyProject) return;
    let cancelled = false;
    const fetchReadiness = async () => {
      setProjectReadiness(prev => ({ ...prev, loading: true }));
      try {
        const [reqRes, detailRes] = await Promise.allSettled([
          getIsometricMonitoringRequirements(selectedCertifyProject),
          getIsometricCertifyProject(selectedCertifyProject),
        ]);
        if (!cancelled) {
          const reqs = reqRes.status === "fulfilled" ? (reqRes.value?.data?.nodes ?? reqRes.value?.data ?? []) : [];
          const detail = detailRes.status === "fulfilled" ? (detailRes.value?.data ?? null) : null;
          setProjectReadiness({ requirements: Array.isArray(reqs) ? reqs : [], projectDetail: detail, loading: false });
        }
      } catch {
        if (!cancelled) setProjectReadiness({ requirements: [], projectDetail: null, loading: false });
      }
    };
    fetchReadiness();
    return () => { cancelled = true; };
  }, [selectedCertifyProject]);

  // Load MinRV VVB readiness + sandbox state whenever the active MinRV project
  // changes. Both come from the parity API (DB-backed) so they are authoritative
  // even when Certify hasn't set `project.verifier` (which external clients
  // cannot do anyway).
  useEffect(() => {
    const localProjectId = typeof window !== "undefined"
      ? localStorage.getItem("selectedProjectId")
      : null;
    if (!localProjectId) {
      setVvbReadiness(null);
      setSandboxState({ isSandbox: false, stage: null });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [readiness, sandbox] = await Promise.allSettled([
          getVVBReadiness(localProjectId),
          getSandboxStatus(localProjectId),
        ]);
        if (cancelled) return;
        if (readiness.status === "fulfilled") setVvbReadiness(readiness.value);
        if (sandbox.status === "fulfilled") {
          setSandboxState({
            isSandbox: !!sandbox.value?.isSandbox,
            stage: (sandbox.value?.stage as LifecycleStage) || null,
          });
        }
      } catch { /* silent */ }
    })();
    return () => { cancelled = true; };
  }, [selectedCertifyProject]);

  const refreshVVBAndSandbox = useCallback(async () => {
    const localProjectId = typeof window !== "undefined"
      ? localStorage.getItem("selectedProjectId")
      : null;
    if (!localProjectId) return;
    try {
      const [r, s] = await Promise.allSettled([
        getVVBReadiness(localProjectId),
        getSandboxStatus(localProjectId),
      ]);
      if (r.status === "fulfilled") setVvbReadiness(r.value);
      if (s.status === "fulfilled") {
        setSandboxState({
          isSandbox: !!s.value?.isSandbox,
          stage: (s.value?.stage as LifecycleStage) || null,
        });
      }
    } catch { /* noop */ }
  }, []);

  const readinessStatus = React.useMemo(() => {
    const { requirements, projectDetail } = projectReadiness;
    const totalReqs = requirements.length;
    const completedReqs = requirements.filter((r: any) => r.status === "satisfied" || r.status === "complete" || r.satisfied === true).length;

    const certifyVerifierSet = !!(projectDetail?.verifier || projectDetail?.vvb || projectDetail?.verification_body);
    const selfAttested = !!vvbReadiness?.selfAttested;
    const selfAttestedSynced = !!vvbReadiness?.certifySynced;

    // Tri-state: external (green), self-attested sandbox (amber), none (red).
    // `verifierAssigned` now reflects "can the submission pipeline proceed?"
    // which is true for both external verifiers AND self-attested sandbox
    // engagements — that is the whole point of the self-attest feature.
    const verifierAssigned = certifyVerifierSet || selfAttested;

    let verifierMode: "external" | "self_attested" | "none" = "none";
    if (certifyVerifierSet) verifierMode = "external";
    else if (selfAttested) verifierMode = "self_attested";

    let verifierLabel = "Not Assigned";
    if (verifierMode === "external") verifierLabel = `Assigned (${vvbReadiness?.vvbName || "VVB"})`;
    else if (verifierMode === "self_attested") {
      verifierLabel = selfAttestedSynced
        ? "Self-attested (Sandbox)"
        : "Self-attested (Not synced)";
    }

    const projectStatus = projectDetail?.status || "unknown";
    // Honour sandbox stage advances when computing "pre-screened" so the
    // attribution retry path and submission pipeline don't deadlock on
    // Certify's draft-project gate.
    const sandboxAdvancedBeyondDraft = sandboxState.isSandbox && sandboxState.stage && sandboxState.stage !== "draft";
    const isPreScreened =
      ["pre_screened", "active", "in_verification", "credits_issued"].includes(projectStatus) ||
      sandboxAdvancedBeyondDraft;

    return {
      totalReqs,
      completedReqs,
      verifierAssigned,
      verifierMode,
      verifierLabel,
      certifyVerifierSet,
      selfAttested,
      selfAttestedSynced,
      certifySourceId: vvbReadiness?.certifySourceId || null,
      projectStatus,
      isPreScreened,
      sandboxAdvancedBeyondDraft: !!sandboxAdvancedBeyondDraft,
      pctComplete: totalReqs > 0 ? Math.round((completedReqs / totalReqs) * 100) : 0,
    };
  }, [projectReadiness, vvbReadiness, sandboxState]);

  const verificationStats = React.useMemo(() => {
    const total = verificationStatements.length;
    const normalizeStatus = (s: string) => {
      const lower = (s || "").toLowerCase();
      if (["submitted", "awaiting_verification", "awaiting_review"].includes(lower)) return "submitted";
      if (["in_review", "under_verification", "in_verification"].includes(lower)) return "in_review";
      if (["verified", "approved"].includes(lower)) return "verified";
      if (["credits_issued", "issued"].includes(lower)) return "credits_issued";
      return lower;
    };
    const normalized = verificationStatements.map((s: any) => normalizeStatus(s.status));
    const submitted = normalized.filter(s => s === "submitted").length;
    const inReview = normalized.filter(s => s === "in_review").length;
    const verified = normalized.filter(s => s === "verified").length;
    const creditsIssued = normalized.filter(s => s === "credits_issued").length;
    return { total, submitted, inReview, verified, creditsIssued };
  }, [verificationStatements]);

  // ── Submission Progress Persistence ──
  // Save progress to localStorage whenever steps or created IDs change
  const PROGRESS_KEY = "isometric_submission_progress";

  useEffect(() => {
    // Only persist if we've started submitting (at least one step is not 'wait')
    if (steps.some(s => s.status !== "wait")) {
      const progress = {
        steps: steps.map(s => ({ key: s.key, status: s.status, error: s.error, result: s.result })),
        createdDatapointIds,
        createdComponentIds,
        createdRemovalId,
        createdStatementId,
        selectedCertifyProject,
        timestamp: Date.now(),
      };
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
        saveUserState(PROGRESS_KEY, progress, selectedCertifyProject || undefined).catch(() => {});
      } catch { /* ignore */ }
    }
  }, [steps, createdDatapointIds, createdComponentIds, createdRemovalId, createdStatementId, selectedCertifyProject]);

  // Restore progress on mount (from localStorage first, then fallback to DB)
  useEffect(() => {
    const restoreProgress = (progress: any) => {
      if (!progress?.timestamp || Date.now() - progress.timestamp > 2 * 60 * 60 * 1000) return false;
      if (progress.createdDatapointIds?.length) setCreatedDatapointIds(progress.createdDatapointIds);
      if (progress.createdComponentIds?.length) setCreatedComponentIds(progress.createdComponentIds);
      if (progress.createdRemovalId) setCreatedRemovalId(progress.createdRemovalId);
      if (progress.createdStatementId) setCreatedStatementId(progress.createdStatementId);
      if (progress.selectedCertifyProject) setSelectedCertifyProject(progress.selectedCertifyProject);
      if (progress.steps) {
        setSteps(prev => prev.map(s => {
          const saved = progress.steps.find((ps: any) => ps.key === s.key);
          return saved ? { ...s, status: saved.status, error: saved.error, result: saved.result } : s;
        }));
      }
      return true;
    };
    try {
      const saved = localStorage.getItem(PROGRESS_KEY);
      if (saved) {
        const progress = JSON.parse(saved);
        if (!restoreProgress(progress)) localStorage.removeItem(PROGRESS_KEY);
      } else {
        // Fallback: try restoring from backend DB
        restoreStateFromBackend(PROGRESS_KEY).then(data => {
          if (data) restoreProgress(data);
        }).catch(() => {});
      }
    } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Load all data sources for parameters + LCA entries from database
  const loadParameters = useCallback(async () => {
    const allParams: any[] = [];

    // Source 1: liveIntelligentParams (from Data Validation)
    try {
      const live = localStorage.getItem("liveIntelligentParams");
      if (live) {
        const parsed = JSON.parse(live);
        if (Array.isArray(parsed) && parsed.length > 0) {
          allParams.push(...parsed);
          // Loaded from liveIntelligentParams
        }
      }
    } catch { /* ignore */ }

    // Source 2: intelligentParams (backup)
    if (allParams.length === 0) {
      try {
        const ip = localStorage.getItem("intelligentParams");
        if (ip) {
          const parsed = JSON.parse(ip);
          if (Array.isArray(parsed) && parsed.length > 0) {
            allParams.push(...parsed);
            // Loaded from intelligentParams
          }
        }
      } catch { /* ignore */ }
    }

    // Source 3: calculationResults / diagnostic_results
    if (allParams.length === 0) {
      try {
        const diag = localStorage.getItem("diagnostic_results") || localStorage.getItem("calculationResults");
        if (diag) {
          const parsed = JSON.parse(diag);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            const skipKeys = ["timestamp", "methodology", "status", "eligibility", "isEligible", "eligible", "project_eligible"];
            Object.entries(parsed).forEach(([key, val]) => {
              if (!skipKeys.includes(key) && typeof val === "number" && val !== 0) {
                allParams.push({ PARAMETER: key, VALUE: val, SOURCE: "diagnostics" });
              }
            });
            // Loaded from diagnostic_results
          }
        }
      } catch { /* ignore */ }
    }

    // Source 4: S3 cached data for m_fluid
    if (!allParams.find(p => (p.PARAMETER || p.parameter) === "m_fluid")) {
      try {
        const s3 = localStorage.getItem("cachedS3DataForCalculation");
        if (s3) {
          const parsed = JSON.parse(s3);
          if (parsed.totalMassTonnes || parsed.totalMass) {
            const tonnes = parsed.totalMassTonnes || (parsed.totalMass / 1000);
            allParams.push({ PARAMETER: "m_fluid", VALUE: tonnes, SOURCE: "s3_cache", UNIT: "tonnes" });
            // Added m_fluid from S3 cache
          }
        }
      } catch { /* ignore */ }
    }

    // Source 5: Load LCA emission entries from backend database (primary source)
    // This is the authoritative source for LCA data — covers all categories:
    // energy_emissions, transportation_emissions, embodied_emissions, leakage_fugitive, miscellaneous
    const loadedLca: any[] = [];
    try {
      const subprojectId = localStorage.getItem("selectedSubProjectId") || localStorage.getItem("subProjectId") || "";
      const methodology = localStorage.getItem("selectedMethodology") || localStorage.getItem("methodology") || "GSC2024";
      if (subprojectId) {
        const lcaData = await apiClient<{ success?: boolean; emissionEntries?: any[] }>(
          `lca/data/${subprojectId}?methodology=${encodeURIComponent(methodology)}`
        );
        if (lcaData.success && Array.isArray(lcaData.emissionEntries) && lcaData.emissionEntries.length > 0) {
          loadedLca.push(...lcaData.emissionEntries);
        }
      }
    } catch {
      // Could not load LCA data from backend — will try localStorage fallback
    }

    // Source 5b: Fallback — LCA from localStorage if DB returned nothing
    if (loadedLca.length === 0) {
      try {
        const subprojectId = localStorage.getItem("selectedSubProjectId") || localStorage.getItem("subProjectId") || "";
        const methodology = localStorage.getItem("selectedMethodology") || "GSC2024";
        const lcaKeys = [
          `lca_emissions_${subprojectId}_${methodology}`,
          `lca_emissions_${subprojectId}_GSC000000`,
          `lca_emissions_${subprojectId}_GSC2024`,
          `lca_emissions_${subprojectId}_ISO000000`,
        ];
        for (const key of lcaKeys) {
          try {
            const raw = localStorage.getItem(key);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed) && parsed.length > 0) {
                loadedLca.push(...parsed);
                // Loaded LCA entries from localStorage fallback
                break;
              }
            }
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    }

    setLcaEntries(loadedLca);

    // Merge LCA entries into allParams (avoid duplicates)
    for (const entry of loadedLca) {
      const paramName = entry.parameter || entry.PARAMETER;
      const val = parseFloat(entry.calculatedValue || entry.calculated_value || entry.VALUE || entry.value || 0);
      if (paramName && val > 0 && !allParams.find(p => (p.PARAMETER || p.parameter) === paramName)) {
        allParams.push({
          PARAMETER: paramName,
          VALUE: val,
          SOURCE: "LCA_CALCULATION",
          UNIT: entry.unit || "tCO2e",
          CATEGORY: entry.category || "energy_emissions",
          ACTIVITY_TYPE: entry.activityType || entry.activity_type || "direct_manual_input",
        });
      }
    }

    setLocalParams(allParams);

    // Load project info
    const info = {
      startDate: localStorage.getItem("projectStartDate") || "",
      endDate: localStorage.getItem("projectEndDate") || "",
      projectName: localStorage.getItem("selectedProjectName") || "",
      registry: localStorage.getItem("selectedRegistry") || "",
    };
    setProjectInfo(info);
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    try {
      await loadParameters();

      let projectId: string | null = null;
      try {
        const projResult = await getIsometricCertifyProjects();
        if (projResult.success && projResult.data?.nodes) {
          setCertifyProjects(projResult.data.nodes);
          if (projResult.data.nodes.length > 0) {
            projectId = projResult.data.nodes[0].id;
            setSelectedCertifyProject(projectId);
          }
        }
      } catch { /* Could not load Certify projects */ }

      try {
        const bpResult = await getIsometricComponentBlueprints();
        if (bpResult.success && bpResult.data?.nodes) {
          setBlueprints(bpResult.data.nodes);
        }
      } catch { /* Could not load component blueprints */ }

      try {
        const ghgResult = await getIsometricGhgStatements(projectId ? { project_id: projectId } : undefined);
        if (ghgResult.success && ghgResult.data?.nodes) {
          setGhgStatements(ghgResult.data.nodes);
        }
      } catch { /* Could not load GHG statements */ }
    } catch {
      // Error loading initial data
    } finally {
      setLoading(false);
    }
  }, [loadParameters]);

  useEffect(() => { loadInitialData(); }, [loadInitialData]);

  useEffect(() => {
    if (selectedCertifyProject) {
      getIsometricRemovalTemplates(selectedCertifyProject)
        .then((result) => {
          if (result.success && result.data?.nodes) setRemovalTemplates(result.data.nodes);
        })
        .catch(() => { /* Could not load removal templates */ });
    }
  }, [selectedCertifyProject]);

  // ── Source Document Upload Handler ──
  const handleSourceDocUpload = async () => {
    if (sourceDocFiles.length === 0 || !selectedCertifyProject) return;
    setUploadingSources(true);
    const results: { name: string; sourceId: string }[] = [];
    try {
      for (const file of sourceDocFiles) {
        const rawFile = file.originFileObj;
        if (!rawFile) continue;
        // 1. Create a source on Isometric
        const sourceRes = await createIsometricSource({
          display_name: file.name,
          description: `Source document: ${file.name}`,
          project_id: selectedCertifyProject,
          type: "DOCUMENT",
        });
        const sourceId = sourceRes?.data?.id;
        if (!sourceId) {
          message.warning(`Could not create source for ${file.name}`);
          continue;
        }
        // 2. Get presigned upload URL from Isometric
        const urlRes = await getIsometricSourceUploadUrl(sourceId, {
          filename: file.name,
          content_type: rawFile.type || "application/octet-stream",
        });
        const presignedUrl = urlRes?.data?.url || urlRes?.data?.upload_url;
        if (presignedUrl) {
          // 3. Upload directly to the presigned URL
          await fetch(presignedUrl, {
            method: "PUT",
            headers: { "Content-Type": rawFile.type || "application/octet-stream" },
            body: rawFile,
          });
        }
        results.push({ name: file.name, sourceId });
      }
      setUploadedDocs(prev => [...prev, ...results]);
      setSourceDocFiles([]);
      if (results.length > 0) {
        message.success(`${results.length} document(s) uploaded to Isometric`);
      }
    } catch (err: any) {
      message.error(`Upload failed: ${err.message || "Unknown error"}`);
    } finally {
      setUploadingSources(false);
    }
  };

  // ── LCA / Local Parameter → Isometric Name Normalization ──
  // Maps common names from our platform to Isometric-compliant snake_case conventions.
  // This ensures proper matching when Isometric references parameters by their standard names.
  const PARAM_NAME_MAP: Record<string, string> = {
    // LCA category emissions — our platform uses CamelCase, Isometric expects snake_case
    "CO2e_Energy": "co2e_energy",
    "CO2e_Electricity_NonIntensive": "co2e_electricity_non_intensive",
    "CO2e_Electricity_Detailed": "co2e_electricity_detailed",
    "CO2e_Electricity_Intensive": "co2e_electricity_intensive",
    "CO2e_Transportation": "co2e_transportation",
    "CO2e_Transportation_Book_Claim": "co2e_transportation_book_claim",
    "CO2e_Embodied": "co2e_embodied",
    "CO2e_Leakage": "co2e_leakage",
    "CO2e_Misc": "co2e_misc",
    "CO2e_Fuel": "co2e_fuel",
    "CO2e_Fuel_Intensive": "co2e_fuel_intensive",
    "CO2e_Counterfactual": "co2e_counterfactual",
    // Monitoring parameters — keep as-is for these (already compatible)
    "m_fluid": "m_fluid",
    "co2_removed": "co2_removed",
    "co2_stored": "co2_stored",
    "net_co2_removal": "net_co2_removal",
    // Common aliases
    "totalEmissions": "total_emissions",
    "TotalEmissions": "total_emissions",
    "netRemoval": "net_co2_removal",
    "NetRemoval": "net_co2_removal",
    "co2Removed": "co2_removed",
    "co2Stored": "co2_stored",
  };

  const normalizeParamName = (name: string): string => {
    return PARAM_NAME_MAP[name] || name;
  };

  // Map parameters to Isometric Certify API datapoint format
  // See: https://docs.isometric.com/user-guides/certify/component-blueprint-library
  // Valid quantity_kinds: mass, mass_carbon, mass_fraction, mass_density, temperature, pressure, volume, volume_flow_rate, percentage, dimensionless, etc.
  // Valid units: kg, tonne, kgCO2e, tCO2e, %, dimensionless, kg / m^3, degC, bar, m^3, m^3 / hour, etc.
  const mapParamsToDatapoints = (params: any): any[] => {
    if (!Array.isArray(params)) return [];
    const quantityKindMap: Record<string, { quantity_kind: string; unit: string }> = {
      // Mass / flow measurements
      m_fluid: { quantity_kind: "mass", unit: "tonne" },
      V_fluid: { quantity_kind: "volume", unit: "m^3" },
      Q_CO2: { quantity_kind: "volume_flow_rate", unit: "m^3 / hour" },
      // Concentration / fraction
      F_CO2: { quantity_kind: "mass_fraction", unit: "%" },
      C_mean_inj: { quantity_kind: "mass_fraction", unit: "%" },
      // Carbon accounting results (CO2e values)
      co2_removed: { quantity_kind: "mass_carbon", unit: "tCO2e" },
      co2_stored: { quantity_kind: "mass_carbon", unit: "tCO2e" },
      net_co2_removal: { quantity_kind: "mass_carbon", unit: "tCO2e" },
      total_emissions: { quantity_kind: "mass_carbon", unit: "tCO2e" },
      C_injected: { quantity_kind: "mass_carbon", unit: "tCO2e" },
      C_stored: { quantity_kind: "mass_carbon", unit: "tCO2e" },
      E_capture: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      E_transport: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      E_injection: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      E_leakage: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      E_released: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      CO2e_Energy: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      CO2e_Transportation: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      CO2e_Embodied: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      CO2e_Leakage: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      CO2e_Misc: { quantity_kind: "mass_carbon", unit: "kgCO2e" },
      // Physical properties
      rho_CO2: { quantity_kind: "mass_density", unit: "kg / m^3" },
      T_ref: { quantity_kind: "temperature", unit: "degC" },
      p_ref: { quantity_kind: "pressure", unit: "bar" },
      // Efficiency
      net_removal_efficiency: { quantity_kind: "percentage", unit: "%" },
      // Time / operational
      monitoring_hours: { quantity_kind: "dimensionless", unit: "dimensionless" },
      // Removal template monitored inputs (feedstock, transport, sampling, energy)
      mass_feedstock: { quantity_kind: "mass", unit: "tonne" },
      feedstock_mass: { quantity_kind: "mass", unit: "tonne" },
      mass: { quantity_kind: "mass", unit: "tonne" },
      sampling_consumables_mass: { quantity_kind: "mass", unit: "tonne" },
      electricity_use: { quantity_kind: "energy", unit: "kWh" },
      lab_electricity_use: { quantity_kind: "energy", unit: "kWh" },
      distance: { quantity_kind: "distance", unit: "km" },
      sample_transport_distance: { quantity_kind: "distance", unit: "km" },
      staff_travel_distance: { quantity_kind: "distance", unit: "km" },
      volume_of_fuel: { quantity_kind: "volume", unit: "liter" },
      volume_material_per_mass: { quantity_kind: "specific_volume", unit: "m3_per_tonne" },
    };
    // Removal-template params that need datapoints even when value is 0
    const REMOVAL_TEMPLATE_PARAMS = new Set([
      "mass_feedstock", "feedstock_mass", "mass", "sampling_consumables_mass",
      "electricity_use", "lab_electricity_use", "distance",
      "sample_transport_distance", "staff_travel_distance",
      "volume_of_fuel", "volume_material_per_mass",
    ]);
    return params
      .filter((p: any) => {
        const rawName = p.PARAMETER || p.parameter;
        const name = normalizeParamName(rawName);
        const value = parseFloat(p.VALUE || p.value);
        return name && !isNaN(value) && (value !== 0 || REMOVAL_TEMPLATE_PARAMS.has(rawName) || REMOVAL_TEMPLATE_PARAMS.has(name));
      })
      .map((p: any) => {
        const rawName = p.PARAMETER || p.parameter;
        const name = normalizeParamName(rawName);
        const value = parseFloat(p.VALUE || p.value);
        const mapping = quantityKindMap[rawName] || quantityKindMap[name] || { quantity_kind: "mass_carbon", unit: "kgCO2e" };
        return {
          localParam: name,
          value,
          ...mapping,
          uncertainty: p.uncertainty || null,
          source: p.SOURCE || p.source || "dynamic_calculation",
          category: p.CATEGORY || p.category || "",
          activityType: p.ACTIVITY_TYPE || p.activityType || p.activity_type || "",
        };
      });
  };

  const updateStepStatus = (index: number, status: SubmissionStep["status"], result?: any, error?: string) => {
    setSteps((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], status, result, error };
      return updated;
    });
  };

  // Generate a unique supplier reference ID
  const genRefId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  // ── Helpers ──────────────────────────────────────────────────────────────
  // Ensure a date string has timezone info (Isometric requires this for some fields)
  const toTzDate = (d: string): string => {
    if (!d) return new Date().toISOString();
    if (d.includes("T")) return d; // already has timezone / time part
    return `${d}T00:00:00Z`;
  };

  // Ensure a plain YYYY-MM-DD date (Isometric uses this for reporting dates)
  const toPlainDate = (d: string): string => {
    if (!d) return new Date().toISOString().split("T")[0];
    return d.split("T")[0];
  };

  // ════════════════════════════════════════════════════════════════════════
  // ISOMETRIC CERTIFY SUBMISSION FLOW
  // ════════════════════════════════════════════════════════════════════════
  // This flow syncs BOTH monitoring data AND LCA/Project Emissions to Isometric Certify.
  //
  // CORRECT ORDER (per Isometric docs):
  // 1. Create Datapoints
  // 2. Create/Reuse GHG Statement (reporting period bundle)
  // 3. Create Removal (within the GHG statement period)
  // 4. Create GHG Statement Components (via POST /ghg_statement_components)
  //    — This creates components AND auto-attributes them to all removals in
  //    the GHG statement. This is the API-recommended way to populate the
  //    "Reporting period emissions" tab on the Isometric dashboard.
  //    See: https://docs.isometric.com/api-reference/certify/attribution
  // ════════════════════════════════════════════════════════════════════════
  // Submission Error Popup
  // ════════════════════════════════════════════════════════════════════════
  const showSubmissionErrorPopup = (errorMessage: string, stepIndex?: number) => {
    const isometricEnv = localStorage.getItem("isometricEnvironment") || "sandbox";
    const dashBase = isometricEnv === "production"
      ? "https://registry.isometric.com"
      : "https://registry.sandbox.isometric.com";
    const projectUrl = selectedCertifyProject
      ? `${dashBase}/account/certify/project/${selectedCertifyProject}`
      : dashBase;

    const errLower = errorMessage.toLowerCase();

    let title = "Submission Failed";
    let problem = errorMessage;
    let why = "";
    let fix = "";
    let link = projectUrl + "/overview";

    if (errLower.includes("no verifier")) {
      title = "Verifier Assignment Pending on Isometric";
      problem = "Your GHG statement was created, but Isometric Certify has not yet assigned a Verification/Validation Body (VVB). The statement is saved as a DRAFT on Certify until a verifier is attached.";
      why = "VVB assignment is an INTERNAL Isometric operation — the public API does not expose a way to attach a VVB from third-party tools like MinRV. Certify's flow is:\n\n1. Draft — You upload dMRV data and project design\n2. Pre-Screen — Isometric reviews your project design (LCA, Feedstock, sections A–E)\n3. VVB Assignment — Isometric ops assigns a verifier once pre-screen passes\n4. Submission — You can then submit the GHG statement for verification\n\nBecause #3 is Isometric-side, MinRV cannot force it — but for sandbox / test projects you have two options below.";
      fix = sandboxState.isSandbox
        ? "SANDBOX OPTIONS:\n• Use 'Sandbox Admin Controls' above to advance the internal lifecycle (pre_screen → validated → verified → issued). Each advance pushes an audit Source to Certify and replays queued attributions.\n• Or open the 'Verification & VVB' step and click 'Self-attest' → 'Push to Certify now'. This records a verification_attestation Source on Certify and MinRV will treat the verifier as assigned for submission purposes.\n• Email support@isometric.com with your project IDs to request real sandbox issuance from Isometric ops.\n\nPRODUCTION:\n1. Complete Project Design (LCA, Feedstock, sections A–E)\n2. Wait for Isometric to pre-screen and assign a VVB\n3. Return here and click 'Retry Submit'"
        : "1. Complete Project Design on the Isometric Certify Dashboard (LCA, Feedstock, sections A–E, 62 questions)\n2. Wait for Isometric to pre-screen your project and assign a VVB — this is a manual Isometric operation\n3. Return here and click 'Retry Submit'\n\nFor test / sandbox usage you can also mark this project as Sandbox in Project Settings to unlock admin self-advance controls.";
      link = projectUrl + "/project-design";
    } else if (errLower.includes("report_url") || errLower.includes("report url")) {
      title = "Missing Report URL";
      problem = "The GHG statement submission requires a publicly accessible report URL.";
      why = "Isometric's verifier needs access to your GHG statement report document to perform their audit.";
      fix = "Enter a publicly accessible URL (e.g., Google Drive link, S3 URL) in the 'GHG Statement Report URL' field below, then retry the submission.";
    } else if (errLower.includes("removal") && (errLower.includes("empty") || errLower.includes("no removal"))) {
      title = "No Removals Found";
      problem = "The GHG statement has no carbon removals linked to it.";
      why = "A GHG statement must contain at least one removal entry with CO2e data before it can be submitted.";
      fix = "Go back to the Data Validation step and ensure your removal data is correctly mapped, then re-run the submission.";
    } else if (errLower.includes("unauthorized") || errLower.includes("401")) {
      title = "Authentication Failed";
      problem = "MinRV could not authenticate with the Isometric API.";
      why = "Your Isometric access token or client secret may have expired or been rotated.";
      fix = "Go to your Isometric Team Settings, generate new API credentials, and update them in MinRV's Isometric connection settings.";
      link = dashBase + "/account/team/api-keys";
    } else if (errLower.includes("422") || errLower.includes("validation")) {
      title = "Validation Error";
      problem = errorMessage;
      why = "The data submitted doesn't meet Isometric's validation requirements.";
      fix = "Check the error details above for specific fields that need correction, fix the data, and retry.";
    } else if (stepIndex !== undefined) {
      const stepNames = ["Source Upload", "Datapoint Creation", "Removal Creation", "GHG Statement", "Submit for Verification"];
      title = `${stepNames[stepIndex] || "Step " + (stepIndex + 1)} Failed`;
    }

    Modal.error({
      title: (
        <span style={{ fontSize: 16, fontWeight: 700, color: "#dc2626" }}>{title}</span>
      ),
      width: 560,
      centered: true,
      content: (
        <div style={{ marginTop: 8 }}>
          <div style={{ padding: "12px 14px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", marginBottom: 14 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: "#991b1b", marginBottom: 4 }}>What happened:</div>
            <div style={{ fontSize: 12, color: "#7f1d1d" }}>{problem}</div>
          </div>
          {why && (
            <div style={{ padding: "12px 14px", borderRadius: 10, background: "#fffbeb", border: "1px solid #fde68a", marginBottom: 14 }}>
              <div style={{ fontWeight: 600, fontSize: 13, color: "#92400e", marginBottom: 4 }}>Why this happens:</div>
              <div style={{ fontSize: 12, color: "#78350f" }}>{why}</div>
            </div>
          )}
          <div style={{ padding: "12px 14px", borderRadius: 10, background: "#f0fdf4", border: "1px solid #bbf7d0", marginBottom: 14 }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: "#166534", marginBottom: 4 }}>How to fix it:</div>
            <div style={{ fontSize: 12, color: "#15803d", whiteSpace: "pre-line" }}>{fix}</div>
          </div>
          <div style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              fontWeight: 700, fontSize: 12, color: "#FF7A1A",
            }}>
            Check the Project Readiness panel above for details.
          </div>
        </div>
      ),
      okText: "Got it",
      okButtonProps: {
        style: { borderRadius: 8, fontWeight: 700, background: "#FF7A1A", border: "none" },
      },
    });
  };

  // 5. Submit GHG Statement
  // ════════════════════════════════════════════════════════════════════════
  const handleSubmitToIsometric = async () => {
    if (!selectedCertifyProject) { message.error("Please select an Isometric Certify project first"); return; }
    const mapped = mapParamsToDatapoints(localParams);
    if (mapped.length === 0) { message.error("No validated parameters to submit."); return; }

    // Reset state from any previous submission attempt
    setSteps(prev => prev.map(s => ({ ...s, status: "wait" as SubmissionStep["status"], result: undefined, error: undefined })));

    const now = new Date().toISOString();
    const rawProjectStart = localStorage.getItem("projectStartDate") || new Date().toISOString().split("T")[0];
    const rawProjectEnd = localStorage.getItem("projectEndDate") || new Date().toISOString().split("T")[0];
    const startDate = toPlainDate(rawProjectStart);
    const endDate = toPlainDate(rawProjectEnd);
    let dpIds: string[] = [];
    let compIds: string[] = [];
    let removalId: string | null = null;
    let statementId: string | null = null;

    // ── Classify params into emission streams ──
    const LCA_CATEGORY_LABELS: Record<string, string> = {
      energy_emissions: "Energy Emissions (LCA)",
      transportation_emissions: "Transportation Emissions (LCA)",
      embodied_emissions: "Embodied / Material Emissions (LCA)",
      leakage_fugitive: "Leakage & Fugitive Emissions (LCA)",
      miscellaneous: "Miscellaneous Emissions (LCA)",
    };

    const monitoringParams = mapped.filter(dp => dp.source !== "LCA_CALCULATION");
    const lcaParams = mapped.filter(dp => dp.source === "LCA_CALCULATION");
    const lcaByCategory: Record<string, typeof lcaParams> = {};
    for (const lp of lcaParams) {
      const cat = lp.category || "energy_emissions";
      if (!lcaByCategory[cat]) lcaByCategory[cat] = [];
      lcaByCategory[cat].push(lp);
    }

    // Classified: Monitoring params + LCA params by category

    const dpIdToParam: Map<string, typeof mapped[0]> = new Map();
    setSubmitting(true);

    // Pre-load LCA sync status for deduplication (shared across steps 1 + 4)
    let lcaSyncMap: Record<string, { datapointId: string; componentId: string | null }> = {};
    try {
      const subprojectId = localStorage.getItem("selectedSubprojectId");
      if (subprojectId) {
        const syncRes = await getLCASyncStatus(subprojectId);
        if (syncRes?.success && syncRes.data) {
          lcaSyncMap = syncRes.data;
        }
      }
    } catch { /* ignore — proceed without dedup */ }

    // ══════════════════════════════════════════════════════
    // STEP 1: Create Datapoints
    // POST /mrv/v0/datapoints — one per parameter (monitoring + LCA)
    // LCA entries already synced from LCA step are reused, not re-created
    // ══════════════════════════════════════════════════════
    setCurrentStep(0);
    updateStepStatus(0, "process");
    try {

      let reusedCount = 0;
      for (const dp of mapped) {
        try {
          const isLca = dp.source === "LCA_CALCULATION";

          // Skip already-synced LCA entries — reuse their Isometric datapoint ID
          if (isLca && lcaSyncMap[dp.localParam]?.datapointId) {
            const existingDpId = lcaSyncMap[dp.localParam].datapointId;
            dpIds.push(existingDpId);
            dpIdToParam.set(existingDpId, dp);
            reusedCount++;
            continue;
          }

          const categoryLabel = isLca ? (LCA_CATEGORY_LABELS[dp.category || ""] || "LCA") : "Monitoring";
          const dpBody = {
            description: isLca
              ? `${dp.localParam} — ${categoryLabel} calculated from project LCA assessment`
              : `${dp.localParam} measurement from dMRV monitoring system`,
            display_name: isLca ? `LCA: ${dp.localParam}` : dp.localParam,
            measured_at: now,
            project_id: selectedCertifyProject,
            quantity: {
              magnitude: dp.value,
              unit: dp.unit,
              ...(dp.uncertainty ? { standard_deviation: dp.uncertainty } : {}),
            },
            source_ids: [],
            supplier_reference_id: genRefId(`dp_${dp.localParam}`),
            type: "CONSTANT",
          };
          // Creating datapoint for dp.localParam
          const dpResult = await createIsometricDatapoint(dpBody);
          if (dpResult.success && dpResult.data?.id) {
            dpIds.push(dpResult.data.id);
            dpIdToParam.set(dpResult.data.id, dp);
          } else {
            console.warn(`[Datapoint] ${dp.localParam}: API returned`, dpResult.message || dpResult);
          }
        } catch (dpErr: any) {
          console.error(`[Datapoint] ${dp.localParam} failed:`, dpErr?.message || dpErr);
          // Continue with next datapoint — partial success is acceptable
        }
      }
      setCreatedDatapointIds(dpIds);
      updateStepStatus(0, dpIds.length > 0 ? "finish" : "error",
        { created: dpIds.length - reusedCount, reused: reusedCount, total: mapped.length, monitoring: monitoringParams.length, lca: lcaParams.length },
        dpIds.length === 0 ? "No datapoints created" : undefined);
      if (dpIds.length === 0) { setSubmitting(false); return; }
    } catch (err: any) {
      updateStepStatus(0, "error", null, err.message);
      setSubmitting(false);
      return;
    }

    // ══════════════════════════════════════════════════════
    // STEP 2: Create / Reuse GHG Statement
    // POST /mrv/v0/ghg_statements
    // We create the GHG Statement BEFORE components so we can use
    // POST /ghg_statement_components to link them automatically.
    // ══════════════════════════════════════════════════════
    setCurrentStep(1);
    updateStepStatus(1, "process");
    try {
      let freshStatements: any[] = [];
      try {
        const freshGhg = await getIsometricGhgStatements(
          selectedCertifyProject ? { project_id: selectedCertifyProject } : undefined
        );
        if (freshGhg.success && freshGhg.data?.nodes) {
          freshStatements = freshGhg.data.nodes;
          setGhgStatements(freshStatements);
        }
      } catch (ghsFetchErr: any) {
        console.warn("[GHG] Could not fetch existing statements:", ghsFetchErr?.message);
      }

      // Always try to create a fresh GHG statement first (with proper dates matching the removal)
      let ghgEndOn = endDate;
      const existingEnds = freshStatements
        .filter((s: any) => s.end_on || s.reporting_period_end)
        .map((s: any) => s.end_on || s.reporting_period_end)
        .sort();

      if (existingEnds.length > 0) {
        const latestEndStr = existingEnds[existingEnds.length - 1];
        const latestEndDate = new Date(latestEndStr);
        const nextStart = new Date(latestEndDate);
        nextStart.setDate(nextStart.getDate() + 1);
        const proposedEnd = new Date(ghgEndOn);
        if (proposedEnd < nextStart) {
          const newEnd = new Date(nextStart);
          newEnd.setFullYear(newEnd.getFullYear() + 1);
          ghgEndOn = newEnd.toISOString().split("T")[0];
        }
      }

      const ghgBody = { start_on: startDate, end_on: ghgEndOn, project_id: selectedCertifyProject };
      try {
        const ghgResult = await createIsometricGhgStatement(ghgBody);
        if (ghgResult.success && ghgResult.data?.id) {
          statementId = ghgResult.data.id;
          setCreatedStatementId(statementId);
          updateStepStatus(1, "finish", ghgResult.data);
        }
      } catch (createErr: any) {
        console.warn("[GHG] Create failed, will try reusing a draft:", createErr?.message);
      }

      // Fallback: reuse an existing DRAFT from the SAME project only
      if (!statementId) {
        const draft = freshStatements.find((s: any) =>
          (s.status || "").toLowerCase() === "draft" &&
          (s.project_id === selectedCertifyProject || s.project?.id === selectedCertifyProject)
        );
        if (draft) {
          statementId = draft.id;
          setCreatedStatementId(statementId);
          updateStepStatus(1, "finish", { id: draft.id, reused: true });
        } else {
          updateStepStatus(1, "error", null, "Could not create or find a GHG statement for this project");
        }
      }
    } catch (err: any) {
      updateStepStatus(1, "error", null, err.message);
    }

    // Guard: GHG Statement is required for proper component attribution
    if (!statementId) {
      message.error("GHG Statement creation failed. Cannot proceed without a valid GHG statement.");
      setSubmitting(false);
      return;
    }

    // ══════════════════════════════════════════════════════
    // STEP 3: Create Removal
    // POST /mrv/v0/removals
    // The removal falls within the GHG statement's reporting period.
    //
    // Per Isometric docs, a removal is created FROM a removal template.
    // The template has components with monitored inputs that need datapoints.
    // We fetch the full template detail, then map our created datapoints
    // to the template's required monitored inputs.
    // ══════════════════════════════════════════════════════
    setCurrentStep(2);
    updateStepStatus(2, "process");
    try {
      const template = removalTemplates.length > 0 ? removalTemplates[0] : null;

      if (!template) {
        updateStepStatus(2, "finish", { skipped: true, reason: "No removal templates available for this project" });
      } else {
        // Fetch the full template detail to get component structure
        let templateDetail: any = null;
        try {
          const detailResult = await getIsometricRemovalTemplateDetail(selectedCertifyProject, template.id);
          templateDetail = detailResult?.success ? detailResult.data : (detailResult || null);
          // Template detail fetched
        } catch (detailErr) {
          // Could not fetch template detail, use list data as fallback
          templateDetail = template; // fallback to list data
        }

        // Build removal_template_components from the template's groups → components
        // Template structure: { groups: [{ components: [{ id, inputs: [{ input_key, type, quantity_kind }] }] }] }
        // Only "monitored" inputs need our datapoints; "fixed" inputs are inherited from template.
        //
        // IMPORTANT: Isometric requires ALL template components to be listed.
        // Components with no matchable monitored data get an empty inputs array.
        // Each datapoint can only be used ONCE across all removal_template_components.

        // Map quantity_kind → preferred local param names (TYPE-SAFE matching)
        const QK_TO_PARAMS: Record<string, string[]> = {
          mass_carbon: ["co2_stored", "co2_removed", "C_stored", "C_injected", "net_co2_removal"],
          mass: ["m_fluid", "mass_feedstock", "feedstock_mass", "mass", "sampling_consumables_mass"],
          energy: ["electricity_use", "lab_electricity_use"],
          distance: ["distance", "sample_transport_distance", "staff_travel_distance"],
          volume: ["volume_of_fuel"],
          specific_volume: ["volume_material_per_mass"],
        };

        // Direct input_key → local param override (most specific, type-safe)
        const INPUT_KEY_TO_PARAM: Record<string, string[]> = {
          off_platform_sequestration: ["co2_stored", "co2_removed", "C_stored", "C_injected"],
          mass_feedstock: ["mass_feedstock", "feedstock_mass", "m_fluid"],
          feedstock_mass: ["feedstock_mass", "mass_feedstock", "m_fluid"],
          mass: ["mass", "mass_feedstock", "feedstock_mass", "m_fluid", "sampling_consumables_mass"],
          electricity_use: ["electricity_use", "lab_electricity_use"],
          grid_carbon_intensity: [],
          carbon_intensity: [],
          energy: [],
          distance: ["distance", "sample_transport_distance", "staff_travel_distance"],
          volume_of_fuel: ["volume_of_fuel"],
          volume_material_per_mass: ["volume_material_per_mass"],
          fuel_combustion_carbon_intensity: [],
          emissions_factor: [],
        };

        // KNOWN non-measurement params: these should never map to template inputs
        const EXCLUDED_PARAMS = new Set([
          "monitoring_hours", "net_removal_efficiency", "measurement_error",
          "overall_uncertainty", "storage_permit_number",
        ]);

        // Extract all components from groups
        const allRtcComponents: any[] = [];
        const tpl = templateDetail || template;
        if (tpl?.groups && Array.isArray(tpl.groups)) {
          for (const group of tpl.groups) {
            if (group.components && Array.isArray(group.components)) {
              allRtcComponents.push(...group.components);
            }
          }
        }
        if (allRtcComponents.length === 0) {
          const flat = tpl?.removal_template_components || tpl?.components || [];
          if (Array.isArray(flat)) allRtcComponents.push(...flat);
        }

        // Helper: find a matching datapoint for a template input
        // NOTE: Datapoints CAN be shared across multiple components (Isometric supports this).
        // e.g., the same mass_feedstock datapoint feeds mining, crushing, handling, etc.
        const findMatchForInput = (inputKey: string, qk: string): string | null => {
          // Strategy 1: Direct input_key → param mapping
          const directCandidates = INPUT_KEY_TO_PARAM[inputKey] || [];
          for (const paramName of directCandidates) {
            const found = Array.from(dpIdToParam.entries()).find(
              ([, p]) => p.localParam === paramName && !EXCLUDED_PARAMS.has(p.localParam)
            );
            if (found) return found[0];
          }
          // Strategy 2: quantity_kind → param mapping (type-safe)
          if (qk) {
            const qkCandidates = QK_TO_PARAMS[qk] || [];
            for (const paramName of qkCandidates) {
              const found = Array.from(dpIdToParam.entries()).find(
                ([, p]) => p.localParam === paramName && !EXCLUDED_PARAMS.has(p.localParam)
              );
              if (found) return found[0];
            }
          }
          // Strategy 3: Exact match (local param name === input_key)
          const exactMatch = Array.from(dpIdToParam.entries()).find(
            ([, p]) => p.localParam === inputKey && !EXCLUDED_PARAMS.has(p.localParam)
          );
          return exactMatch ? exactMatch[0] : null;
        };

        let removalResult: any = null;
        const baseRemovalBody: any = {
          started_on: startDate,
          completed_on: endDate,
          project_id: selectedCertifyProject,
          removal_template_id: template.id,
          supplier_reference_id: genRefId("removal"),
        };

        // Isometric API does NOT accept inputs inside removal_template_components.
        // Datapoints are linked to the removal separately via component_attributions (Step 4).
        // Here we just list all template components by ID with empty inputs.
        const allTemplateComponents = allRtcComponents
          .filter((rtc: any) => rtc.id)
          .map((rtc: any) => ({ removal_template_component_id: rtc.id, inputs: [] }));

        try {
          removalResult = await createIsometricRemoval({
            ...baseRemovalBody,
            removal_template_components: allTemplateComponents,
          });
        } catch (removalErr: any) {
          const detail = removalErr?.message || String(removalErr);
          updateStepStatus(2, "error", null, detail);
          message.error(`Removal creation failed: ${detail}`, 8);
          showSubmissionErrorPopup(detail, 2);
          setSubmitting(false);
          return;
        }

        const resultId = removalResult?.data?.id || removalResult?.id;
        if (resultId) {
          removalId = resultId;
          setCreatedRemovalId(removalId);
          updateStepStatus(2, "finish", {
            ...(removalResult?.data || removalResult),
            componentsIncluded: allTemplateComponents.length,
          });
        } else {
          const errMsg = removalResult?.message || "Removal creation returned no ID";
          updateStepStatus(2, "error", null, errMsg);
          message.error("Removal creation failed — see details below.", 8);
          setSubmitting(false);
          return;
        }
      }
    } catch (err: any) {
      updateStepStatus(2, "error", null, err.message);
      message.error(`Removal step failed: ${err.message}`);
      setSubmitting(false);
      return;
    }

    // ══════════════════════════════════════════════════════
    // STEP 4: Create GHG Statement Components
    //
    // Isometric formula: Net CO₂ Removed = Sequestration - Emissions
    // We create BOTH:
    //   a) SEQUESTRATION component (co2_removed/co2_stored) — CO₂ stored
    //   b) ACTIVITY (emission) components (LCA entries only) — deducted from gross
    //
    // IMPORTANT: Only params in CO₂e units become components.
    //   Raw measurements (m_fluid, rho_CO2, T_ref, etc.) stay as datapoints only.
    //   The constant_activity_emissions blueprint expects mass_carbon inputs.
    //
    // API input types (required in both GHS and standalone endpoints):
    //   CreateComponentScalarInput: { __typename, datapoint_id, input_key }
    //   CreateComponentListInput: { __typename, datapoint_ids, input_key }
    // ══════════════════════════════════════════════════════
    setCurrentStep(3);
    updateStepStatus(3, "process");
    const componentErrors: string[] = [];
    // Track the component_group_key for each standalone component (parallel to compIds)
    const compGroupKeys: string[] = [];
    try {
      let ghsCompCreated = 0;
      let standaloneCreated = 0;

      // ── Classify parameters ──
      // Sequestration params: the gross CO₂ removed/stored (drives "Tonnes removed")
      const SEQUESTRATION_PARAMS = ["co2_removed", "co2_stored", "C_stored", "C_injected", "net_co2_removal"];

      // Emission params from monitoring that are in CO₂e units (can become components)
      const EMISSION_PARAMS = [
        "E_capture", "E_transport", "E_injection", "E_leakage", "E_released",
        "total_emissions", "E_ECO", "E_MA", "E_reversal",
        "CO2e_Energy", "CO2e_Transportation", "CO2e_Embodied", "CO2e_Leakage", "CO2e_Misc",
      ];

      // ── Dynamic blueprint discovery ──
      // Find the best sequestration blueprint from what's available
      const seqBlueprints = blueprints.filter((bp: any) => {
        const key = bp.key || "";
        const bpType = (bp.type || "").toLowerCase();
        return bpType === "sequestration" ||
          key.includes("sequestration") ||
          key.includes("mineralization") ||
          key === "off_platform_sequestration" ||
          key === "dac_sequestration";
      });

      // Prefer mineralization, then off-platform, then any sequestration
      const seqBlueprint =
        seqBlueprints.find((bp: any) => (bp.key || "").includes("mineralization")) ||
        seqBlueprints.find((bp: any) => bp.key === "off_platform_sequestration") ||
        seqBlueprints[0];

      const seqBlueprintKey = seqBlueprint?.key || "off_platform_sequestration";
      // Input key: for single-input sequestration blueprints, the input key typically matches the blueprint key
      const seqInputKey =
        seqBlueprint?.inputs?.[0]?.key ||
        seqBlueprint?.inputs?.[0]?.input_key ||
        seqBlueprintKey; // fallback: input key = blueprint key (Isometric convention)

      // If no blueprints loaded, defaults will be used for component creation

      // ── Helper: create a single component (GHS endpoint first, standalone fallback) ──
      // isSequestration=true skips GHS endpoint (Isometric rejects sequestration via GHS)
      const createComp = async (
        dp: typeof mapped[0],
        matchDpId: string,
        displayName: string,
        description: string,
        bpKey: string,
        inputKey: string,
        isSequestration: boolean = false,
        groupKey: string = "miscellaneous",
      ): Promise<boolean> => {
        // Make display_name unique to avoid "already exists" errors on resubmission
        const uniqueSuffix = `_${Date.now().toString(36).slice(-4)}`;
        const uniqueDisplayName = `${displayName.slice(0, 94)}${uniqueSuffix}`;
        let ghsFailed = false;
        let ghsErrMsg = "";

        // Attempt 1: GHG Statement Component (auto-attributes to removals)
        // NOTE: Isometric API rejects sequestration type via GHS endpoint — skip to standalone
        if (statementId && !isSequestration) {
          try {
            const ghsBody = {
              component_data: {
                activity_started_at: toTzDate(startDate),
                activity_completed_at: toTzDate(endDate),
                component_blueprint_key: bpKey,
                description,
                display_name: uniqueDisplayName, // Unique to avoid duplicate name errors
                inputs: [{
                  __typename: "CreateComponentScalarInput" as const,
                  datapoint_id: matchDpId,
                  input_key: inputKey,
                }],
                project_id: selectedCertifyProject,
                supplier_reference_id: genRefId(`ghscomp_${dp.localParam}`),
              },
              ghg_statement_id: statementId,
            };
            const result = await createIsometricGhgStatementComponent(ghsBody);
            if (result.success && result.data?.id) {
              compIds.push(result.data.id);
              compGroupKeys.push(groupKey);
              ghsCompCreated++;
              return true;
            }
            // If API returned success:false, capture for possible fallback
            if (!result.success) {
              ghsFailed = true;
              ghsErrMsg = result.message || result.details || "Unknown error";
              if (typeof ghsErrMsg !== "string") ghsErrMsg = JSON.stringify(ghsErrMsg);
            }
          } catch (ghsErr: any) {
            ghsFailed = true;
            ghsErrMsg = ghsErr?.message || String(ghsErr);
            // GHS component failed — will try standalone fallback
          }
        }

        // Attempt 2: Standalone POST /components (also requires __typename)
        try {
          const compBody = {
            component_blueprint_key: bpKey,
            project_id: selectedCertifyProject,
            display_name: uniqueDisplayName,
            description,
            activity_started_at: toTzDate(startDate),
            activity_completed_at: toTzDate(endDate),
            inputs: [{
              __typename: "CreateComponentScalarInput" as const,
              datapoint_id: matchDpId,
              input_key: inputKey,
            }],
            supplier_reference_id: genRefId(`comp_${dp.localParam}`),
          };
          const compResult = await createIsometricComponent(compBody);
          if (compResult.success && compResult.data?.id) {
            compIds.push(compResult.data.id);
            compGroupKeys.push(groupKey);
            standaloneCreated++;
            // Standalone succeeded — don't report the GHS error since fallback worked
            return true;
          }
          if (!compResult.success) {
            const errDetail = compResult.message || compResult.details || "Unknown error";
            // Both GHS and standalone failed — report both
            if (ghsFailed) componentErrors.push(`GHS[${dp.localParam}]: ${ghsErrMsg}`);
            componentErrors.push(`Standalone[${dp.localParam}]: ${typeof errDetail === "string" ? errDetail : JSON.stringify(errDetail)}`);
          }
        } catch (standaloneErr: any) {
          const msg = standaloneErr?.message || String(standaloneErr);
          // Both GHS and standalone failed — report both
          if (ghsFailed) componentErrors.push(`GHS[${dp.localParam}]: ${ghsErrMsg}`);
          componentErrors.push(`Standalone[${dp.localParam}]: ${msg}`);
        }
        return false;
      };

      // ═══════════════════════════════════════════
      // 4a: SEQUESTRATION component — the CO₂ stored
      // This drives "Tonnes removed" on Isometric dashboard
      // ═══════════════════════════════════════════
      const seqParam = mapped.find(dp => SEQUESTRATION_PARAMS.includes(dp.localParam));
      if (seqParam) {
        const seqDpId = Array.from(dpIdToParam.entries()).find(([, p]) => p.localParam === seqParam.localParam)?.[0];
        if (seqDpId) {
          await createComp(
            seqParam, seqDpId,
            `CO2 Sequestered: ${seqParam.localParam}`,
            `Gross CO2 sequestered: ${seqParam.value} ${seqParam.unit}. Primary removal quantity.`,
            seqBlueprintKey,
            seqInputKey,
            true, // isSequestration — must use standalone endpoint, not GHS
            "co2-stored", // matches template group key
          );
        }
      } else {
        message.warning("No CO2 sequestration parameter found (co2_removed, co2_stored). Tonnes removed will show as 0 on Isometric.", 8);
      }

      // ═══════════════════════════════════════════
      // 4b: ACTIVITY (emission) components — LCA entries
      // Only LCA entries are guaranteed to be in CO₂e units
      // Skip entries already synced from the LCA step (reuse component IDs)
      // ═══════════════════════════════════════════
      for (const [category, catParams] of Object.entries(lcaByCategory)) {
        const label = LCA_CATEGORY_LABELS[category] || `LCA: ${category}`;
        for (const lp of catParams) {
          // If this LCA entry was already synced from the LCA step, reuse its component ID
          if (lcaSyncMap[lp.localParam]?.componentId) {
            compIds.push(lcaSyncMap[lp.localParam].componentId!);
            compGroupKeys.push("miscellaneous"); // LCA-synced components → miscellaneous group
            continue;
          }
          const matchDpId = Array.from(dpIdToParam.entries()).find(([, p]) => p.localParam === lp.localParam)?.[0];
          if (!matchDpId) continue;
          await createComp(
            lp, matchDpId,
            `${label}: ${lp.localParam}`.slice(0, 100),
            `${lp.localParam} — ${label}. Value: ${lp.value} ${lp.unit}`,
            "constant_activity_emissions",
            "constant_activity_emissions",
            false, // not sequestration
            "miscellaneous", // LCA emissions → miscellaneous group
          );
        }
      }

      // ═══════════════════════════════════════════
      // 4c: ACTIVITY (emission) components — monitoring emission totals
      // Only params that are already in CO₂e units (not raw measurements)
      // Raw measurements (m_fluid, rho_CO2, T_ref) stay as datapoints only
      // ═══════════════════════════════════════════
      for (const mp of monitoringParams) {
        if (SEQUESTRATION_PARAMS.includes(mp.localParam)) continue;
        if (!EMISSION_PARAMS.includes(mp.localParam)) continue; // Skip raw measurements
        const matchDpId = Array.from(dpIdToParam.entries()).find(([, p]) => p.localParam === mp.localParam)?.[0];
        if (!matchDpId) continue;
        await createComp(
          mp, matchDpId,
          `Monitoring Emission: ${mp.localParam}`.slice(0, 100),
          `${mp.localParam} emission from dMRV monitoring. Value: ${mp.value} ${mp.unit}`,
          "constant_activity_emissions",
          "constant_activity_emissions",
          false, // not sequestration
          "miscellaneous", // monitoring emissions → miscellaneous group
        );
      }

      setCreatedComponentIds(compIds);

      // Build detailed status
      const compErrorSummary = componentErrors.length > 0
        ? `${componentErrors.length} error(s): ${componentErrors[0]}${componentErrors.length > 1 ? ` (+${componentErrors.length - 1} more)` : ""}`
        : undefined;

      updateStepStatus(3, compIds.length > 0 ? "finish" : "error", {
        created: compIds.length,
        ghsLinked: ghsCompCreated,
        standalone: standaloneCreated,
        hasSequestration: !!seqParam,
        errors: componentErrors.length > 0 ? componentErrors : undefined,
      }, compIds.length === 0 ? (compErrorSummary || "No components created") : compErrorSummary);

      // If standalone components were created, link them to removals.
      // Certify gates structural edits (components -> removal) until the
      // project is at least pre-screened. If our local lifecycle state says
      // the project hasn't been advanced yet (draft, or the attribution
      // itself errors with a lifecycle/gate message), we enqueue the
      // attribution into pending_attributions instead of hammering Certify.
      // It will be replayed automatically after a successful sandbox-advance.
      if (standaloneCreated > 0 && removalId) {
        const standaloneStartIdx = ghsCompCreated;
        const standaloneIds = compIds.slice(standaloneStartIdx);
        const standaloneGroupKeys = compGroupKeys.slice(standaloneStartIdx);
        const componentsPayload = standaloneIds.map((cid, i) => ({
          attribution_factor: 1.0,
          component_group_key: standaloneGroupKeys[i] || "miscellaneous",
          component_id: cid,
        }));
        const attributionBody = { components_to_add: componentsPayload };
        const localProjectId = typeof window !== "undefined"
          ? localStorage.getItem("selectedProjectId") : null;

        const queueForLater = async (reason: string) => {
          if (!localProjectId) return false;
          try {
            await sandboxQueueAttribution({
              projectId: localProjectId,
              removalId: removalId!,
              components: componentsPayload,
              isometricProjectId: selectedCertifyProject || undefined,
            });
            console.info(`[Attribution] Queued for replay (${reason})`);
            message.info("Component attribution queued — it will be applied automatically after the project is pre-screened or advanced via Sandbox Admin Controls.", 6);
            return true;
          } catch (qErr: any) {
            console.warn(`[Attribution] Failed to queue for replay: ${qErr?.message}`);
            return false;
          }
        };

        // Short-circuit: if the project hasn't been advanced beyond draft,
        // queue immediately instead of provoking a known Certify 409/422.
        const canAttemptNow = readinessStatus.isPreScreened || readinessStatus.sandboxAdvancedBeyondDraft;
        if (!canAttemptNow) {
          const queued = await queueForLater("pre_screen_not_reached");
          if (!queued) {
            componentErrors.push("Attribution: queued locally (will retry after pre-screen).");
          }
        } else {
          try {
            await updateIsometricRemovalComponents(removalId, attributionBody);
          } catch (attrErr: any) {
            const attrMsg = (attrErr?.message || String(attrErr)).toLowerCase();
            const isLifecycleGate =
              attrMsg.includes("pre_screen") ||
              attrMsg.includes("pre-screen") ||
              attrMsg.includes("not pre") ||
              attrMsg.includes("draft") ||
              attrMsg.includes("lifecycle") ||
              attrMsg.includes("status") && attrMsg.includes("409");

            if (isLifecycleGate) {
              await queueForLater("certify_rejected_lifecycle");
            } else {
              let attrSuccess = false;
              for (let retry = 0; retry < 3 && !attrSuccess; retry++) {
                await new Promise(r => setTimeout(r, (retry + 1) * 2000));
                try {
                  await updateIsometricRemovalComponents(removalId, attributionBody);
                  attrSuccess = true;
                  console.info(`[Attribution] Retry ${retry + 1} succeeded`);
                } catch { /* retry */ }
              }
              if (!attrSuccess) {
                const queued = await queueForLater("retry_exhausted");
                if (!queued) {
                  componentErrors.push(`Attribution: ${attrErr?.message || attrMsg}`);
                  message.warning("Components created but could not be linked to removal. Queued for later replay.", 8);
                }
              }
            }
          }
        }
      }
    } catch (err: any) {
      updateStepStatus(3, "error", null, err.message);
      message.error(`Component creation failed: ${err.message}`);
      setSubmitting(false);
      return;
    }

    // ══════════════════════════════════════════════════════
    // STEP 5: Submit GHG Statement for Verification
    // POST /mrv/v0/ghg_statements/{id}/submit
    // ══════════════════════════════════════════════════════
    setCurrentStep(4);
    updateStepStatus(4, "process");
    try {
      if (statementId) {
        const effectiveReportUrl = reportUrl || `${window.location.origin}/process?report=ghg_statement&id=${statementId}`;
        const submitBody = { ghg_statement_report_url: effectiveReportUrl };
        // Submitting GHG Statement
        const submitResult = await submitIsometricGhgStatement(statementId, submitBody);
        if (submitResult.success) {
          updateStepStatus(4, "finish", submitResult.data);
          message.success("Successfully submitted to Isometric for verification!");
        } else {
          const errMsg = (submitResult.message || "").toLowerCase();
          if (errMsg.includes("no verifier")) {
            const isometricEnv = localStorage.getItem("isometricEnvironment") || "sandbox";
            const dashDomain = isometricEnv === "production" ? "registry.isometric.com" : "registry.sandbox.isometric.com";
            updateStepStatus(4, "warning", {
              pendingVerifier: true,
              statementId,
              dashboardUrl: `https://${dashDomain}/account/certify/project/${selectedCertifyProject}/ghg-statement/${statementId}`,
            });
          } else {
            updateStepStatus(4, "error", null, submitResult.message || "Submission failed");
          }
          showSubmissionErrorPopup(submitResult.message || "Submission failed", 4);
        }
      } else {
        updateStepStatus(4, "finish", { skipped: true, reason: "No GHG statement created" });
      }
    } catch (err: any) {
      const errMsg = (err.message || "").toLowerCase();
      if (errMsg.includes("no verifier")) {
        const isometricEnv2 = localStorage.getItem("isometricEnvironment") || "sandbox";
        const dashDomain2 = isometricEnv2 === "production" ? "registry.isometric.com" : "registry.sandbox.isometric.com";
        updateStepStatus(4, "warning", {
          pendingVerifier: true,
          statementId,
          dashboardUrl: `https://${dashDomain2}/account/certify/project/${selectedCertifyProject}/ghg-statement/${statementId}`,
        });
      } else {
        updateStepStatus(4, "error", null, err.message);
      }
      showSubmissionErrorPopup(err.message || "Submission failed", 4);
    }

    setSubmitting(false);
    // Clear persisted progress on successful completion (warning state means submission is pending, not complete)
    const allDone = steps.every(s => s.status === "finish");
    if (allDone) {
      try { localStorage.removeItem(PROGRESS_KEY); } catch { /* ignore */ }
    }
  };

  /**
   * Retry only Step 5 (Submit) for an existing DRAFT GHG statement.
   * Used after Isometric assigns a verifier to the project.
   */
  const handleRetrySubmit = async () => {
    const submitStep = steps.find(s => s.key === "submit");
    const sid = submitStep?.result?.statementId || createdStatementId;
    if (!sid) {
      message.error("No GHG statement found to submit. Please run the full submission flow first.");
      return;
    }

    setRetryingSubmit(true);
    updateStepStatus(4, "process");

    try {
      const url = reportUrl || `${window.location.origin}/process?report=ghg_statement&id=${sid}`;
      const submitBody = { ghg_statement_report_url: url };
      const submitResult = await submitIsometricGhgStatement(sid, submitBody);

      if (submitResult.success) {
        updateStepStatus(4, "finish", submitResult.data);
        message.success("GHG statement successfully submitted to Isometric for verification!");
      } else {
        const errMsg = (submitResult.message || "").toLowerCase();
        if (errMsg.includes("no verifier")) {
          const isometricEnv = localStorage.getItem("isometricEnvironment") || "sandbox";
          const dashDomain = isometricEnv === "production" ? "registry.isometric.com" : "registry.sandbox.isometric.com";
          updateStepStatus(4, "warning", {
            pendingVerifier: true,
            statementId: sid,
            dashboardUrl: `https://${dashDomain}/account/certify/project/${selectedCertifyProject}/ghg-statement/${sid}`,
          });
        } else {
          updateStepStatus(4, "error", null, submitResult.message || "Retry submission failed");
        }
        showSubmissionErrorPopup(submitResult.message || "Retry submission failed", 4);
      }
    } catch (err: any) {
      const errMsg = (err.message || "").toLowerCase();
      if (errMsg.includes("no verifier")) {
        const isometricEnv = localStorage.getItem("isometricEnvironment") || "sandbox";
        const dashDomain = isometricEnv === "production" ? "registry.isometric.com" : "registry.sandbox.isometric.com";
        updateStepStatus(4, "warning", {
          pendingVerifier: true,
          statementId: sid,
          dashboardUrl: `https://${dashDomain}/account/certify/project/${selectedCertifyProject}/ghg-statement/${sid}`,
        });
      } else {
        updateStepStatus(4, "error", null, err.message);
      }
      showSubmissionErrorPopup(err.message || "Retry submission failed", 4);
    }

    setRetryingSubmit(false);
  };

  const mappedDatapoints = mapParamsToDatapoints(localParams);

  // Evaluate checklist
  const checklistResults = DMRV_CHECKLIST.map((item) => {
    const autoResult = item.autoCheck(localParams, projectInfo);
    const manualOverride = manualChecks[item.id];
    const passed = autoResult || manualOverride || false;
    return { ...item, passed };
  });
  const criticalPassed = checklistResults.filter(c => c.critical).every(c => c.passed);
  const totalPassed = checklistResults.filter(c => c.passed).length;
  const checklistScore = Math.round((totalPassed / checklistResults.length) * 100);

  const canSubmit = selectedCertifyProject && mappedDatapoints.length > 0 && criticalPassed;

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 80 }}>
        <Spin size="large" indicator={<LoadingOutlined style={{ fontSize: 40, color: "#FF7A1A" }} spin />} />
        <Paragraph style={{ marginTop: 16, color: "#64748b" }}>Loading Isometric data...</Paragraph>
      </div>
    );
  }

  return (
    <div style={{ padding: "24px" }}>

      {/* AI Pre-Check — Predict Submission Outcome */}
      <Collapse
        style={{ marginBottom: 20, borderRadius: 16, overflow: "hidden", border: "1px solid rgba(234,179,8,0.3)", background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)" }}
        items={[{
          key: "ai-precheck",
          label: (
            <span style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 10 }}>
              <ThunderboltOutlined style={{ color: "#d97706", fontSize: 18 }} />
              AI Pre-Check — Predict Submission Outcome
              <Tag color="gold" style={{ marginLeft: 8, borderRadius: 8 }}>Recommended before submitting</Tag>
            </span>
          ),
          children: <AIVerificationPreCheck />,
        }]}
      />

      <Card
        style={{
          borderRadius: 20,
          marginBottom: 20,
          border: "1px solid rgba(139,92,246,0.15)",
          background: "linear-gradient(135deg, #faf5ff 0%, #f0f9ff 100%)",
          boxShadow: "0 4px 20px rgba(139,92,246,0.08)",
        }}
        bodyStyle={{ padding: "28px" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12,
            background: "linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: "0 4px 12px rgba(139,92,246,0.3)",
          }}>
            <BarChartOutlined style={{ color: "#fff", fontSize: 20 }} />
          </div>
          <div>
            <Title level={5} style={{ margin: 0, fontWeight: 800, fontSize: 15, letterSpacing: "0.5px", textTransform: "uppercase", color: "#1e293b" }}>
              Verification & Submission Status
            </Title>
            <Text style={{ color: "#64748b", fontSize: 12 }}>
              Real-time tracking of GHG statements across the verification pipeline
            </Text>
          </div>
        </div>

        {verificationLoading ? (
          <div style={{ textAlign: "center", padding: 40 }}>
            <Spin indicator={<LoadingOutlined style={{ fontSize: 28, color: "#8b5cf6" }} spin />} />
            <div style={{ marginTop: 10, color: "#94a3b8", fontSize: 13 }}>Loading verification data...</div>
          </div>
        ) : (
          <>
            {/* Stats Row */}
            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
              {[
                { label: "Total Statements", value: verificationStats.total, color: "#475569", bg: "rgba(71,85,105,0.08)", border: "rgba(71,85,105,0.15)" },
                { label: "Submitted", value: verificationStats.submitted, color: "#f97316", bg: "rgba(249,115,22,0.08)", border: "rgba(249,115,22,0.2)" },
                { label: "In Review", value: verificationStats.inReview, color: "#8b5cf6", bg: "rgba(139,92,246,0.08)", border: "rgba(139,92,246,0.2)" },
                { label: "Verified", value: verificationStats.verified, color: "#10b981", bg: "rgba(16,185,129,0.08)", border: "rgba(16,185,129,0.2)" },
                { label: "Credits Issued", value: verificationStats.creditsIssued, color: "#3b82f6", bg: "rgba(59,130,246,0.08)", border: "rgba(59,130,246,0.2)" },
              ].map((stat) => (
                <Col key={stat.label} xs={12} sm={8} md={4} lg={4}>
                  <div style={{
                    textAlign: "center",
                    background: stat.bg,
                    borderRadius: 14,
                    padding: "14px 10px",
                    border: `1px solid ${stat.border}`,
                  }}>
                    <div style={{ fontSize: 22, fontWeight: 800, color: stat.color }}>{stat.value}</div>
                    <div style={{ fontSize: 10, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 600, marginTop: 2 }}>{stat.label}</div>
                  </div>
                </Col>
              ))}
            </Row>

            {/* Statements Table */}
            {verificationStatements.length > 0 ? (
              <Table
                dataSource={verificationStatements}
                rowKey={(r: any, idx?: number) => r.id || r._id || `stmt_${idx}`}
                size="small"
                pagination={verificationStatements.length > 8 ? { pageSize: 8, size: "small" } : false}
                style={{ borderRadius: 12, overflow: "hidden" }}
                columns={[
                  {
                    title: "ID", dataIndex: "id", key: "id", width: 220,
                    render: (id: string) => (
                      <Text copyable={{ text: id }} style={{ fontSize: 11, fontFamily: "monospace", color: "#475569" }}>
                        {id ? `${id.slice(0, 8)}...${id.slice(-6)}` : "—"}
                      </Text>
                    ),
                  },
                  {
                    title: "Period", key: "period", width: 220,
                    render: (_: any, r: any) => {
                      const start = r.reporting_period_start || r.period_start;
                      const end = r.reporting_period_end || r.period_end;
                      return start && end
                        ? <Text style={{ fontSize: 12, color: "#475569" }}>{start} → {end}</Text>
                        : <Text style={{ fontSize: 12, color: "#94a3b8" }}>—</Text>;
                    },
                  },
                  {
                    title: "Status", dataIndex: "status", key: "status", width: 140,
                    render: (s: string) => {
                      const statusKey = (s || "draft").toLowerCase().replace(/\s+/g, "_");
                      const colorMap: Record<string, { bg: string; border: string; text: string }> = {
                        draft: { bg: "rgba(59,130,246,0.08)", border: "rgba(59,130,246,0.3)", text: "#3b82f6" },
                        submitted: { bg: "rgba(249,115,22,0.08)", border: "rgba(249,115,22,0.3)", text: "#f97316" },
                        in_review: { bg: "rgba(139,92,246,0.08)", border: "rgba(139,92,246,0.3)", text: "#8b5cf6" },
                        verified: { bg: "rgba(16,185,129,0.08)", border: "rgba(16,185,129,0.3)", text: "#10b981" },
                        credits_issued: { bg: "rgba(16,185,129,0.12)", border: "rgba(16,185,129,0.4)", text: "#059669" },
                      };
                      const colors = colorMap[statusKey] || colorMap.draft;
                      return (
                        <Tag style={{
                          fontSize: 11, borderRadius: 6, fontWeight: 700,
                          background: colors.bg, border: `1px solid ${colors.border}`, color: colors.text,
                        }}>
                          {(s || "draft").replace(/_/g, " ").toUpperCase()}
                        </Tag>
                      );
                    },
                  },
                  {
                    title: "Net CO₂e", key: "net_co2e", width: 140,
                    render: (_: any, r: any) => {
                      const val = r.net_co2e_kg ?? r.net_carbon_removed_kg ?? r.net_co2e;
                      return val != null
                        ? <Text style={{ fontSize: 12, fontWeight: 700, color: "#10b981" }}>{Number(val).toLocaleString()} kg</Text>
                        : <Text style={{ fontSize: 12, color: "#94a3b8" }}>—</Text>;
                    },
                  },
                ]}
              />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={<Text style={{ color: "#94a3b8", fontSize: 13 }}>No GHG statements found. Submit data below to create one.</Text>}
                style={{ padding: "20px 0" }}
              />
            )}
          </>
        )}
      </Card>

      {/* ── PROJECT READINESS ─────────────────────────────────────────── */}
      {selectedCertifyProject && !projectReadiness.loading && (
        <Card
          style={{ borderRadius: 16, marginBottom: 24, border: readinessStatus.verifierAssigned ? "1px solid rgba(16,185,129,0.3)" : "1px solid rgba(245,158,11,0.3)", background: readinessStatus.verifierAssigned ? "rgba(16,185,129,0.03)" : "rgba(245,158,11,0.03)" }}
          bodyStyle={{ padding: "16px 24px" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <Title level={5} style={{ margin: 0, fontWeight: 800 }}>
              <SafetyCertificateOutlined style={{ marginRight: 8, color: readinessStatus.verifierAssigned ? "#10b981" : "#f59e0b" }} />
              Project Readiness
            </Title>
            <Tag color={readinessStatus.verifierAssigned ? "success" : "warning"} style={{ borderRadius: 8, fontWeight: 700 }}>
              {readinessStatus.verifierAssigned ? "Ready to Submit" : "Setup Required"}
            </Tag>
          </div>
          <Row gutter={[16, 12]}>
            <Col xs={24} sm={8}>
              <div style={{ padding: 12, borderRadius: 10, background: "rgba(99,102,241,0.06)", textAlign: "center" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>Project Status</div>
                <Tag color={readinessStatus.isPreScreened ? "green" : "orange"} style={{ marginTop: 6, borderRadius: 8, fontWeight: 600, textTransform: "capitalize" }}>
                  {(readinessStatus.projectStatus || "unknown").replace(/_/g, " ")}
                </Tag>
              </div>
            </Col>
            <Col xs={24} sm={8}>
              <div style={{ padding: 12, borderRadius: 10, background: "rgba(99,102,241,0.06)", textAlign: "center" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>Monitoring Requirements</div>
                <div style={{ marginTop: 6, fontWeight: 800, fontSize: 18, color: readinessStatus.pctComplete === 100 ? "#10b981" : "#f59e0b" }}>
                  {readinessStatus.completedReqs}/{readinessStatus.totalReqs}
                  <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 4, color: "#94a3b8" }}>({readinessStatus.pctComplete}%)</span>
                </div>
              </div>
            </Col>
            <Col xs={24} sm={8}>
              <div style={{ padding: 12, borderRadius: 10, background: "rgba(99,102,241,0.06)", textAlign: "center" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em" }}>Verifier (VVB)</div>
                <Tag
                  color={
                    readinessStatus.verifierMode === "external" ? "green"
                    : readinessStatus.verifierMode === "self_attested"
                      ? (readinessStatus.selfAttestedSynced ? "gold" : "orange")
                      : "red"
                  }
                  style={{ marginTop: 6, borderRadius: 8, fontWeight: 600 }}
                >
                  {readinessStatus.verifierLabel}
                </Tag>
              </div>
            </Col>
          </Row>
          {readinessStatus.verifierMode === "none" && (
            <Alert
              type="warning"
              showIcon
              style={{ marginTop: 12, borderRadius: 10 }}
              message="Verifier not yet assigned"
              description={
                <span>
                  Isometric assigns a VVB after your project design is complete and passes pre-screening — this is an
                  <b> internal Isometric operation </b> and cannot be triggered from the public API. For sandbox / test
                  projects you can self-attest from the <b>Verification &amp; VVB</b> step to unblock the submission pipeline.
                </span>
              }
            />
          )}
          {readinessStatus.verifierMode === "self_attested" && (
            <Alert
              type={readinessStatus.selfAttestedSynced ? "info" : "warning"}
              showIcon
              style={{ marginTop: 12, borderRadius: 10 }}
              message={
                readinessStatus.selfAttestedSynced
                  ? "Self-attested (Sandbox) — audit pushed to Certify"
                  : "Self-attested (Sandbox) — not yet synced to Certify"
              }
              description={
                readinessStatus.selfAttestedSynced ? (
                  <span>
                    An audit <b>Source</b> document has been written to Isometric Certify for this project
                    {readinessStatus.certifySourceId ? <> (source ID <code>{readinessStatus.certifySourceId}</code>)</> : null}.
                    Submission and credit issuance in sandbox remain subject to Isometric's internal verification.
                  </span>
                ) : (
                  <span>
                    Your self-attestation is recorded locally in MinRV but has not been pushed to Certify yet.
                    Open the <b>Verification &amp; VVB</b> step and click <b>Push to Certify now</b> to create the audit Source document.
                  </span>
                )
              }
            />
          )}
        </Card>
      )}

      {/* ── SANDBOX ADMIN CONTROLS ──────────────────────────────────────── */}
      {sandboxState.isSandbox && selectedCertifyProject && (
        <Card
          style={{
            borderRadius: 16,
            marginBottom: 24,
            border: "1px solid rgba(245,158,11,0.35)",
            background: "linear-gradient(135deg, rgba(245,158,11,0.05), rgba(251,146,60,0.03))",
          }}
          bodyStyle={{ padding: "16px 24px" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <Title level={5} style={{ margin: 0, fontWeight: 800, color: "#b45309" }}>
              <ThunderboltOutlined style={{ marginRight: 8, color: "#f59e0b" }} />
              Sandbox Admin Controls
            </Title>
            <Tag color="orange" style={{ borderRadius: 8, fontWeight: 700 }}>
              Stage: {(sandboxState.stage || "draft").replace(/_/g, " ").toUpperCase()}
            </Tag>
          </div>
          <Paragraph style={{ marginBottom: 12, color: "#78350f", fontSize: 13 }}>
            This project is flagged as <b>sandbox</b>. You can advance the internal lifecycle stage below to unblock
            Certify operations that would normally wait for Isometric ops (pre-screen, verifier assignment, issuance).
            Every advance is mirrored to Certify as an audit <b>Source</b> document and will replay any queued component
            attributions.
          </Paragraph>
          <Space wrap>
            {(["pre_screen","vvb_review","validated","awaiting_verification","verified","issued"] as LifecycleStage[]).map((stage) => {
              const order: LifecycleStage[] = ["draft","pre_screen","vvb_review","validated","awaiting_verification","verified","issued"];
              const currentIdx = order.indexOf((sandboxState.stage as LifecycleStage) || "draft");
              const targetIdx = order.indexOf(stage);
              const disabled = targetIdx <= currentIdx;
              return (
                <Button
                  key={stage}
                  type={targetIdx === currentIdx + 1 ? "primary" : "default"}
                  disabled={disabled}
                  loading={advancingStage === stage}
                  onClick={async () => {
                    const localProjectId = typeof window !== "undefined"
                      ? localStorage.getItem("selectedProjectId") : null;
                    if (!localProjectId) return;
                    setAdvancingStage(stage);
                    try {
                      await sandboxAdvance(localProjectId, stage);
                      message.success(`Advanced sandbox stage → ${stage.replace(/_/g, " ")}`);
                      await refreshVVBAndSandbox();
                    } catch (err: any) {
                      message.error(err?.message || "Failed to advance sandbox stage");
                    } finally {
                      setAdvancingStage(null);
                    }
                  }}
                  style={{ borderRadius: 8, fontWeight: 600, textTransform: "capitalize" }}
                >
                  {stage.replace(/_/g, " ")}
                </Button>
              );
            })}
          </Space>
        </Card>
      )}

      {/* ── QUICK LINKS ──────────────────────────────────────────────────── */}
      <Row gutter={[16, 16]} style={{ marginBottom: 28 }}>
        <Col xs={24} sm={8}>
          <Card
            hoverable
            style={{
              borderRadius: 16,
              border: "1px solid rgba(59,130,246,0.15)",
              background: "rgba(59,130,246,0.03)",
              textAlign: "center",
              cursor: "pointer",
            }}
            bodyStyle={{ padding: "18px 12px" }}
            onClick={() => setCurrent(8)}
          >
            <GlobalOutlined style={{ fontSize: 22, color: "#3b82f6", marginBottom: 8 }} />
            <div style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>View Registry Hub</div>
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>Dashboard, credits & status</div>
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card
            hoverable
            style={{
              borderRadius: 16,
              border: "1px solid rgba(139,92,246,0.15)",
              background: "rgba(139,92,246,0.03)",
              textAlign: "center",
              cursor: "pointer",
            }}
            bodyStyle={{ padding: "18px 12px" }}
            onClick={() => setCurrent(5)}
          >
            <FileTextOutlined style={{ fontSize: 22, color: "#8b5cf6", marginBottom: 8 }} />
            <div style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>Back to Data Quality Review</div>
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>Review data quality</div>
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card
            hoverable
            style={{
              borderRadius: 16,
              border: "1px solid rgba(16,185,129,0.15)",
              background: "rgba(16,185,129,0.03)",
              textAlign: "center",
              cursor: "pointer",
            }}
            bodyStyle={{ padding: "18px 12px" }}
            onClick={() => setCurrent(8)}
          >
            <EyeOutlined style={{ fontSize: 22, color: "#10b981", marginBottom: 8 }} />
            <div style={{ fontWeight: 700, fontSize: 13, color: "#1e293b" }}>View Registry Hub</div>
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>Credits, orders & deliveries</div>
          </Card>
        </Col>
      </Row>

      {/* ── MANUAL SUBMISSION FLOW DIVIDER ────────────────────────────── */}
      <div style={{ margin: "8px 0 24px", textAlign: "center" }}>
        <Divider style={{ borderColor: "rgba(255,122,26,0.2)" }}>
          <Space size={10} align="center">
            <CloudUploadOutlined style={{ color: "#FF7A1A", fontSize: 16 }} />
            <span style={{ fontWeight: 800, fontSize: 13, letterSpacing: "0.5px", textTransform: "uppercase", color: "#FF7A1A" }}>
              Manual Submission Flow
            </span>
          </Space>
        </Divider>
        <Text style={{ color: "#94a3b8", fontSize: 12 }}>
          Use this to manually push all data to Isometric in one batch
        </Text>
      </div>

      {/* ── HEADER CARD ─────────────────────────────────────────────────── */}
      <Card
        style={{
          borderRadius: 20,
          marginBottom: 20,
          border: "none",
          background: "linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #0f2027 100%)",
          boxShadow: "0 8px 32px rgba(255,122,26,0.18), 0 2px 8px rgba(0,0,0,0.18)",
          overflow: "hidden",
          position: "relative",
        }}
        bodyStyle={{ padding: "28px 28px 24px" }}
      >
        {/* Decorative glow */}
        <div style={{ position: "absolute", top: -40, right: -40, width: 200, height: 200, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,122,26,0.18) 0%, transparent 70%)", pointerEvents: "none" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 14,
              background: "linear-gradient(135deg, #FF8A3D 0%, #FF6B35 100%)",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 4px 16px rgba(255,122,26,0.4)",
              flexShrink: 0,
            }}>
              <CloudUploadOutlined style={{ color: "white", fontSize: 24 }} />
            </div>
            <div>
              <Title level={4} style={{ margin: 0, color: "#fff", fontWeight: 800, fontSize: 18 }}>
                Submit to Isometric — Certify Workflow
              </Title>
              <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 13 }}>
                dMRV-compliant data submission to Isometric Certify API
              </Text>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ textAlign: "center", background: "rgba(255,122,26,0.12)", borderRadius: 12, padding: "8px 16px", border: "1px solid rgba(255,122,26,0.3)" }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#FF7A1A" }}>{mappedDatapoints.length}</div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Parameters</div>
            </div>
            <div style={{ textAlign: "center", background: criticalPassed ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)", borderRadius: 12, padding: "8px 16px", border: `1px solid ${criticalPassed ? "rgba(16,185,129,0.3)" : "rgba(239,68,68,0.3)"}` }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: criticalPassed ? "#10b981" : "#ef4444" }}>{checklistScore}%</div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Compliance</div>
            </div>
            <div style={{ textAlign: "center", background: "rgba(59,130,246,0.12)", borderRadius: 12, padding: "8px 16px", border: "1px solid rgba(59,130,246,0.3)" }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#60a5fa" }}>{ghgStatements.length}</div>
              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", textTransform: "uppercase", letterSpacing: "0.5px" }}>GHG Statements</div>
            </div>
          </div>
        </div>

        {/* Certify project selector inside header */}
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.8px", fontWeight: 600 }}>
            Isometric Certify Project
          </Text>
          <div style={{ marginTop: 8 }}>
            {certifyProjects.length > 0 ? (
              <Space wrap>
                {certifyProjects.map((p) => (
                  <Tag
                    key={p.id}
                    onClick={() => setSelectedCertifyProject(p.id)}
                    style={{
                      cursor: "pointer", padding: "6px 18px", fontSize: 13, borderRadius: 10, fontWeight: 600,
                      background: selectedCertifyProject === p.id ? "linear-gradient(135deg,#FF8A3D,#FF6B35)" : "rgba(255,255,255,0.08)",
                      border: selectedCertifyProject === p.id ? "none" : "1px solid rgba(255,255,255,0.15)",
                      color: selectedCertifyProject === p.id ? "#fff" : "rgba(255,255,255,0.7)",
                      boxShadow: selectedCertifyProject === p.id ? "0 2px 12px rgba(255,122,26,0.4)" : "none",
                      transition: "all 0.2s ease",
                    }}
                  >
                    {p.name || p.id}
                  </Tag>
                ))}
              </Space>
            ) : (
              <Alert message="No Certify projects found. Please import or create a project in Project Setup first." type="warning" showIcon style={{ borderRadius: 10 }} />
            )}
          </div>
        </div>
      </Card>

      {/* ── dMRV COMPLIANCE CHECKLIST ──────────────────────────────────── */}
      <Card
        size="small"
        style={{ borderRadius: 20, marginBottom: 20, border: "1px solid rgba(255,122,26,0.15)", boxShadow: "0 4px 20px rgba(255,122,26,0.06)" }}
        headStyle={{ background: "linear-gradient(135deg, rgba(255,122,26,0.08) 0%, rgba(255,107,53,0.04) 100%)", borderBottom: "1px solid rgba(255,122,26,0.12)", borderRadius: "20px 20px 0 0", padding: "14px 20px" }}
        title={
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Space>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg,#FF8A3D,#FF6B35)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <SafetyCertificateOutlined style={{ color: "#fff", fontSize: 15 }} />
              </div>
              <span style={{ fontWeight: 700, fontSize: 14, color: "#0f172a" }}>dMRV Compliance Checklist</span>
            </Space>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Progress
                type="circle"
                percent={checklistScore}
                size={44}
                strokeColor={checklistScore === 100 ? "#10b981" : checklistScore >= 50 ? "#FF7A1A" : "#ef4444"}
                trailColor="rgba(255,122,26,0.12)"
                format={(p) => <span style={{ fontSize: 11, fontWeight: 800, color: checklistScore === 100 ? "#10b981" : "#FF7A1A" }}>{p}%</span>}
              />
              <Tag
                style={{
                  fontWeight: 700, fontSize: 12, borderRadius: 8, padding: "4px 12px",
                  background: checklistScore === 100 ? "rgba(16,185,129,0.1)" : checklistScore >= 50 ? "rgba(255,122,26,0.1)" : "rgba(239,68,68,0.1)",
                  border: `1px solid ${checklistScore === 100 ? "#10b981" : checklistScore >= 50 ? "#FF7A1A" : "#ef4444"}`,
                  color: checklistScore === 100 ? "#10b981" : checklistScore >= 50 ? "#FF7A1A" : "#ef4444",
                }}
              >
                {totalPassed}/{checklistResults.length} Passed
              </Tag>
            </div>
          </div>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {checklistResults.map((item) => {
            const passed = item.passed;
            const isCritical = item.critical;
            const borderColor = passed ? "#10b981" : isCritical ? "#ef4444" : "#f59e0b";
            const bgColor = passed ? "rgba(16,185,129,0.04)" : isCritical ? "rgba(239,68,68,0.04)" : "rgba(245,158,11,0.04)";
            return (
              <div
                key={item.id}
                style={{
                  display: "flex", alignItems: "center", gap: 12, padding: "10px 14px",
                  borderRadius: 12, background: bgColor, borderLeft: `3px solid ${borderColor}`,
                  border: `1px solid ${borderColor}20`, transition: "all 0.2s ease",
                }}
              >
                <div style={{
                  width: 32, height: 32, borderRadius: 8,
                  background: passed ? "rgba(16,185,129,0.12)" : isCritical ? "rgba(239,68,68,0.10)" : "rgba(245,158,11,0.10)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 15, color: borderColor, flexShrink: 0,
                }}>
                  {passed ? <CheckCircleOutlined /> : isCritical ? <CloseCircleOutlined /> : item.icon}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Text strong style={{ fontSize: 13, color: "#1e293b" }}>{item.requirement}</Text>
                    {isCritical && (
                      <Tag style={{ fontSize: 10, lineHeight: "16px", padding: "0 5px", borderRadius: 4, background: "rgba(239,68,68,0.1)", border: "1px solid #ef4444", color: "#ef4444" }}>
                        Required
                      </Tag>
                    )}
                  </div>
                  <Text style={{ fontSize: 11, color: "#64748b" }}>{item.description}</Text>
                </div>
                <div>
                  {passed ? (
                    <Tag style={{ borderRadius: 8, fontWeight: 700, background: "rgba(16,185,129,0.1)", border: "1px solid #10b981", color: "#10b981", padding: "2px 10px" }}>PASS</Tag>
                  ) : (
                    <Checkbox
                      checked={manualChecks[item.id] || false}
                      onChange={(e) => setManualChecks(prev => ({ ...prev, [item.id]: e.target.checked }))}
                      style={{ fontSize: 11 }}
                    >
                      <span style={{ fontSize: 11, color: "#64748b" }}>Confirm</span>
                    </Checkbox>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {!criticalPassed && (
          <Alert
            message="Critical requirements not met"
            description="All items marked 'Required' must pass before submission. Generate data on the Data Validation page and complete LCA entries."
            type="error"
            showIcon
            style={{ marginTop: 14, borderRadius: 12 }}
          />
        )}
      </Card>

      {/* ── PARAMETER MAPPING ───────────────────────────────────────────── */}
      <Card
        size="small"
        style={{ borderRadius: 20, marginBottom: 20, border: "1px solid rgba(255,122,26,0.15)", boxShadow: "0 4px 20px rgba(255,122,26,0.06)" }}
        headStyle={{ background: "linear-gradient(135deg, rgba(255,122,26,0.08) 0%, rgba(255,107,53,0.04) 100%)", borderBottom: "1px solid rgba(255,122,26,0.12)", borderRadius: "20px 20px 0 0", padding: "14px 20px" }}
        title={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Space>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg,#FF8A3D,#FF6B35)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <BuildOutlined style={{ color: "#fff", fontSize: 15 }} />
              </div>
              <span style={{ fontWeight: 700, fontSize: 14, color: "#0f172a" }}>Parameter Mapping</span>
              <Tag style={{ borderRadius: 8, fontWeight: 700, background: "rgba(255,122,26,0.1)", border: "1px solid rgba(255,122,26,0.3)", color: "#FF7A1A", fontSize: 12 }}>
                {mappedDatapoints.length} parameters
              </Tag>
            </Space>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={loadParameters}
              style={{ borderRadius: 8, border: "1px solid rgba(255,122,26,0.3)", color: "#FF7A1A", background: "rgba(255,122,26,0.06)" }}
            >
              Refresh
            </Button>
          </div>
        }
      >
        {mappedDatapoints.length > 0 ? (
          <Table
            columns={[
              {
                title: "Parameter", dataIndex: "localParam", key: "localParam",
                render: (name: string) => (
                  <Text code style={{ fontSize: 12, background: "rgba(255,122,26,0.07)", padding: "2px 7px", borderRadius: 5, color: "#c2410c", border: "1px solid rgba(255,122,26,0.18)" }}>
                    {name}
                  </Text>
                ),
              },
              {
                title: "Value", dataIndex: "value", key: "value", align: "right" as const,
                render: (v: number) => <Text strong style={{ color: "#0f172a", fontSize: 13 }}>{v?.toFixed(4)}</Text>,
              },
              {
                title: "Quantity Kind", dataIndex: "quantity_kind", key: "quantity_kind",
                render: (qk: string) => (
                  <Tag style={{ borderRadius: 6, background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)", color: "#3b82f6", fontSize: 11 }}>
                    {qk?.replace(/_/g, " ")}
                  </Tag>
                ),
              },
              {
                title: "Unit", dataIndex: "unit", key: "unit",
                render: (u: string) => <Text style={{ fontSize: 12, color: "#64748b" }}>{u}</Text>,
              },
              {
                title: "Source", dataIndex: "source", key: "source",
                render: (s: string) => {
                  const isLca = s === "LCA_CALCULATION";
                  return (
                    <Tag style={{
                      fontSize: 11, borderRadius: 6, fontWeight: 600,
                      background: isLca ? "rgba(139,92,246,0.1)" : "rgba(16,185,129,0.1)",
                      border: `1px solid ${isLca ? "rgba(139,92,246,0.3)" : "rgba(16,185,129,0.3)"}`,
                      color: isLca ? "#8b5cf6" : "#10b981",
                    }}>
                      {s}
                    </Tag>
                  );
                },
              },
            ]}
            dataSource={mappedDatapoints}
            rowKey="localParam"
            pagination={false}
            size="small"
            rowClassName={(_, idx) => idx % 2 === 0 ? "" : ""}
            onRow={(_, idx) => ({
              style: {
                background: (idx ?? 0) % 2 === 0 ? "#fff" : "rgba(255,122,26,0.02)",
              }
            })}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <span style={{ color: "#94a3b8" }}>
                No parameters found.{" "}
                <Button type="link" size="small" onClick={loadParameters} style={{ color: "#FF7A1A", padding: 0 }}>Refresh</Button>
                {" "}or run &apos;Generate Data Dynamically&apos; on the Data Validation page.
              </span>
            }
          />
        )}
      </Card>

      {/* ── SUBMISSION WORKFLOW ─────────────────────────────────────────── */}
      <Card
        size="small"
        style={{ borderRadius: 20, marginBottom: 20, border: "1px solid rgba(255,122,26,0.15)", boxShadow: "0 4px 20px rgba(255,122,26,0.06)" }}
        headStyle={{ background: "linear-gradient(135deg, rgba(255,122,26,0.08) 0%, rgba(255,107,53,0.04) 100%)", borderBottom: "1px solid rgba(255,122,26,0.12)", borderRadius: "20px 20px 0 0", padding: "14px 20px" }}
        title={
          <Space>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg,#FF8A3D,#FF6B35)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <SendOutlined style={{ color: "#fff", fontSize: 15 }} />
            </div>
            <span style={{ fontWeight: 700, fontSize: 14, color: "#0f172a" }}>Submission Workflow</span>
            {submitting && <Tag style={{ borderRadius: 8, background: "rgba(255,122,26,0.1)", border: "1px solid rgba(255,122,26,0.3)", color: "#FF7A1A", fontWeight: 700 }}>In Progress</Tag>}
          </Space>
        }
      >
        {/* Step progress bar */}
        <div style={{ marginBottom: 20 }}>
          <Steps
            current={currentStep}
            size="small"
            items={steps.map((step, idx) => ({
              title: <span style={{ fontSize: 12, fontWeight: 600, color: step.status === "finish" ? "#10b981" : step.status === "error" ? "#ef4444" : step.status === "warning" ? "#d97706" : step.status === "process" ? "#FF7A1A" : "#94a3b8" }}>{step.title}</span>,
              description: <span style={{ fontSize: 10, color: "#94a3b8" }}>{step.description}</span>,
              status: step.status === "warning" ? "wait" : step.status,
              icon: step.status === "process"
                ? <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(255,122,26,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}><LoadingOutlined style={{ color: "#FF7A1A", fontSize: 14 }} /></div>
                : step.status === "finish"
                ? <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(16,185,129,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}><CheckCircleOutlined style={{ color: "#10b981", fontSize: 14 }} /></div>
                : step.status === "error"
                ? <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(239,68,68,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}><CloseCircleOutlined style={{ color: "#ef4444", fontSize: 14 }} /></div>
                : step.status === "warning"
                ? <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(245,158,11,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}><ClockCircleOutlined style={{ color: "#d97706", fontSize: 14 }} /></div>
                : <div style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(148,163,184,0.12)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#94a3b8", fontWeight: 700 }}>{idx + 1}</div>,
            }))}
          />
        </div>

        {/* Step results */}
        {steps.some((s) => s.status !== "wait") && (
          <div style={{ marginBottom: 20, borderRadius: 14, background: "rgba(248,250,252,0.8)", border: "1px solid #e2e8f0", padding: "14px 16px" }}>
            {steps.map((step) => (
              step.status !== "wait" && (
                <div key={step.key} style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid rgba(226,232,240,0.6)" }}>
                  <div style={{
                    width: 24, height: 24, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center",
                    background: step.status === "finish" ? "rgba(16,185,129,0.1)" : step.status === "error" ? "rgba(239,68,68,0.1)" : step.status === "warning" ? "rgba(245,158,11,0.1)" : "rgba(255,122,26,0.1)",
                  }}>
                    {step.status === "finish" ? <CheckCircleOutlined style={{ color: "#10b981", fontSize: 12 }} /> :
                     step.status === "error" ? <CloseCircleOutlined style={{ color: "#ef4444", fontSize: 12 }} /> :
                     step.status === "warning" ? <ExclamationCircleOutlined style={{ color: "#d97706", fontSize: 12 }} /> :
                     step.status === "process" ? <LoadingOutlined style={{ color: "#FF7A1A", fontSize: 12 }} /> : null}
                  </div>
                  <Text strong style={{ fontSize: 12, color: "#1e293b", minWidth: 130 }}>{step.title}</Text>
                  {step.result?.pendingVerifier
                    ? <Tag style={{ fontSize: 11, borderRadius: 6, background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", color: "#d97706" }}>DRAFT — Awaiting verifier (not submitted)</Tag>
                    : step.result?.reused
                    ? <Tag style={{ fontSize: 11, borderRadius: 6, background: "rgba(6,182,212,0.1)", border: "1px solid rgba(6,182,212,0.3)", color: "#0891b2" }}>Reused existing</Tag>
                    : step.result?.skipped
                    ? <Tag style={{ fontSize: 11, borderRadius: 6, background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", color: "#d97706" }}>Skipped: {step.result.reason || ""}</Tag>
                    : step.result?.created !== undefined
                    ? (
                      <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <Tag style={{ fontSize: 11, borderRadius: 6, background: step.result.created > 0 ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)", border: `1px solid ${step.result.created > 0 ? "rgba(16,185,129,0.3)" : "rgba(239,68,68,0.3)"}`, color: step.result.created > 0 ? "#10b981" : "#ef4444" }}>
                          {step.result.created} created{step.result.ghsLinked ? ` (${step.result.ghsLinked} GHS-linked)` : ""}
                        </Tag>
                        {step.result.errors?.length > 0 && (
                          <Tooltip title={step.result.errors.join("\n")}>
                            <Tag style={{ fontSize: 11, borderRadius: 6, background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.3)", color: "#d97706", cursor: "help" }}>
                              {step.result.errors.length} error(s)
                            </Tag>
                          </Tooltip>
                        )}
                      </span>
                    )
                    : step.result?.id
                    ? <Tag style={{ fontSize: 11, borderRadius: 6, background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.3)", color: "#10b981" }}>ID: {step.result.id.slice(0, 20)}...</Tag>
                    : step.error
                    ? <Tooltip title={step.error}><Tag style={{ fontSize: 11, borderRadius: 6, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.3)", color: "#ef4444", cursor: "help" }}>{step.error.slice(0, 80)}{step.error.length > 80 ? "..." : ""}</Tag></Tooltip>
                    : step.status === "process"
                    ? <Tag style={{ fontSize: 11, borderRadius: 6, background: "rgba(255,122,26,0.1)", border: "1px solid rgba(255,122,26,0.3)", color: "#FF7A1A" }}>In progress...</Tag>
                    : null}
                </div>
              )
            ))}
          </div>
        )}

        {/* Missing Monitored Inputs Detail — shown when Create Removal has missing data */}
        {steps[2]?.status === "error" && steps[2]?.result?.missingMonitored && (
          <Card
            size="small"
            style={{ marginBottom: 16, borderRadius: 10, border: "1px solid #ef4444", background: "#fef2f2" }}
            title={<Text strong style={{ color: "#ef4444" }}>Missing Monitored Inputs for Carbon Removal</Text>}
          >
            <Alert
              message="The Isometric removal template requires monitored inputs that are not yet available as datapoints."
              description="Add the missing parameters below via the Data Validation page, then re-submit."
              type="error"
              showIcon
              style={{ marginBottom: 12, borderRadius: 8 }}
            />
            <Table
              dataSource={(steps[2].result.missingMonitored as { component: string; inputs: string[] }[]).flatMap(
                (m: { component: string; inputs: string[] }, ci: number) =>
                  m.inputs.map((inp: string, ii: number) => ({
                    key: `${ci}-${ii}`,
                    component: m.component,
                    input: inp,
                    status: "Missing",
                  }))
              )}
              columns={[
                { title: "Template Component", dataIndex: "component", key: "component", render: (t: string) => <Text style={{ fontSize: 12 }}>{t}</Text> },
                { title: "Required Input", dataIndex: "input", key: "input", render: (t: string) => <Text code style={{ fontSize: 12 }}>{t}</Text> },
                { title: "Status", dataIndex: "status", key: "status", render: () => <Tag color="red">Missing</Tag> },
              ]}
              pagination={false}
              size="small"
              style={{ borderRadius: 8 }}
            />
          </Card>
        )}

        {/* API Attempt Errors — shown when Create Removal failed with diagnostic details */}
        {steps[2]?.status === "error" && steps[2]?.result?.attemptErrors && (steps[2].result.attemptErrors as string[]).length > 0 && (
          <Card
            size="small"
            style={{ marginBottom: 16, borderRadius: 10, border: "1px solid #ef4444", background: "#fef2f2" }}
            title={<Text strong style={{ color: "#ef4444" }}>Removal Creation — API Error Details</Text>}
          >
            <Alert
              message="The Isometric API rejected the removal creation request. Details of each attempt are shown below."
              description="This usually means the removal template needs further configuration. Check your Carbon Accounting setup and ensure all required parameters are filled."
              type="error"
              showIcon
              style={{ marginBottom: 12, borderRadius: 8 }}
            />
            {(steps[2].result.attemptErrors as string[]).map((err: string, i: number) => (
              <div key={`attempt-err-${i}`} style={{ marginBottom: 6, padding: 8, background: "#fff5f5", borderRadius: 6, border: "1px solid #fecaca" }}>
                <Text code style={{ fontSize: 11, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{err}</Text>
              </div>
            ))}
          </Card>
        )}

          {/* True success: all steps finished (submitted to Isometric) */}
          {steps.every((s) => s.status === "finish") && (
            <div style={{
              marginBottom: 20, borderRadius: 14, padding: "16px 20px",
              background: "linear-gradient(135deg, rgba(16,185,129,0.08) 0%, rgba(16,185,129,0.04) 100%)",
              border: "1px solid rgba(16,185,129,0.25)",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(16,185,129,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <CheckCircleOutlined style={{ color: "#10b981", fontSize: 16 }} />
                </div>
                <Text strong style={{ color: "#065f46", fontSize: 14 }}>dMRV Data Successfully Submitted to Isometric</Text>
              </div>
              <Text style={{ color: "#047857", fontSize: 12 }}>
                All monitoring data, datapoints, components, removals, and GHG statement have been submitted to Isometric Certify for verification.
              </Text>
            </div>
          )}

          {/* Isometric Validation Lifecycle — shown when awaiting verifier */}
          {steps.find(s => s.key === "submit")?.status === "warning" && steps.find(s => s.key === "submit")?.result?.pendingVerifier && (() => {
            const pStatus = (readinessStatus.projectStatus || "").toLowerCase().replace(/_/g, " ");
            const isDraft = pStatus.includes("draft") || pStatus === "unknown" || !pStatus;
            const isPreScreen = pStatus.includes("pre") || pStatus.includes("screen");
            const isActive = pStatus.includes("active") || pStatus.includes("verification");

            const lifecycleSteps = [
              { key: "data", label: "dMRV Data Upload", desc: "Datapoints, components, removals & GHG statement", done: true },
              { key: "design", label: "Project Design", desc: `${readinessStatus.pctComplete}% of monitoring requirements complete`, done: readinessStatus.pctComplete >= 80 },
              { key: "prescreen", label: "Pre-Screen Review", desc: isPreScreen ? "Isometric is reviewing your project" : isDraft ? "Waiting for project design completion" : "Pre-screen passed", done: isActive, active: isPreScreen },
              {
                key: "verifier",
                label: "Verifier Assignment",
                desc:
                  readinessStatus.verifierMode === "external"
                    ? `VVB assigned by Isometric${readinessStatus.verifierLabel ? ` — ${readinessStatus.verifierLabel}` : ""}`
                    : readinessStatus.verifierMode === "self_attested"
                      ? (readinessStatus.selfAttestedSynced
                          ? "Self-attested (Sandbox) — audit Source pushed to Certify"
                          : "Self-attested (Sandbox) — pending push to Certify")
                      : sandboxState.isSandbox
                        ? "Use Sandbox Admin Controls to advance, or Self-attest from the Verification step"
                        : "Isometric assigns a VVB after pre-screen (internal Isometric operation)",
                done: readinessStatus.verifierAssigned,
                active: readinessStatus.verifierMode === "self_attested" && !readinessStatus.selfAttestedSynced,
              },
              {
                key: "submit",
                label: "GHG Statement Submission",
                desc: readinessStatus.verifierAssigned
                  ? "Ready to submit"
                  : sandboxState.isSandbox
                    ? "Advance the sandbox stage or self-attest to unblock submission"
                    : "Waiting for Isometric to assign a verifier",
                done: false,
              },
            ];

            const completedCount = lifecycleSteps.filter(s => s.done).length;
            const activeIdx = lifecycleSteps.findIndex(s => !s.done);

            const isometricEnv = localStorage.getItem("isometricEnvironment") || "sandbox";
            const dashBase = isometricEnv === "production" ? "https://registry.isometric.com" : "https://registry.sandbox.isometric.com";
            const projectDesignUrl = selectedCertifyProject ? `${dashBase}/account/certify/project/${selectedCertifyProject}/project-design` : "";

            return (
              <div style={{
                marginBottom: 20, borderRadius: 16, padding: "20px 24px",
                background: "linear-gradient(135deg, rgba(245,158,11,0.06) 0%, rgba(255,122,26,0.03) 100%)",
                border: "1px solid rgba(245,158,11,0.2)",
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: "linear-gradient(135deg, #f59e0b, #d97706)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <SafetyCertificateOutlined style={{ color: "#fff", fontSize: 17 }} />
                    </div>
                    <div>
                      <Text strong style={{ color: "#1e293b", fontSize: 15, display: "block", lineHeight: 1.2 }}>Isometric Validation Lifecycle</Text>
                      <Text style={{ color: "#94a3b8", fontSize: 11 }}>{completedCount} of {lifecycleSteps.length} stages complete</Text>
                    </div>
                  </div>
                  <Tag style={{ borderRadius: 8, fontWeight: 700, fontSize: 11, background: isPreScreen ? "rgba(59,130,246,0.1)" : "rgba(245,158,11,0.1)", border: `1px solid ${isPreScreen ? "rgba(59,130,246,0.3)" : "rgba(245,158,11,0.3)"}`, color: isPreScreen ? "#3b82f6" : "#d97706" }}>
                    {isPreScreen ? "In Pre-Screen" : isDraft ? "Draft" : pStatus.toUpperCase()}
                  </Tag>
                </div>

                {/* Lifecycle Steps */}
                <div style={{ position: "relative", paddingLeft: 20 }}>
                  {/* Vertical connector line */}
                  <div style={{ position: "absolute", left: 13, top: 14, bottom: 14, width: 2, background: "linear-gradient(to bottom, #10b981 0%, #f59e0b 50%, #e2e8f0 100%)", borderRadius: 1 }} />

                  {lifecycleSteps.map((step, idx) => {
                    const isActive = idx === activeIdx;
                    const iconBg = step.done ? "#10b981" : isActive ? "#f59e0b" : "#e2e8f0";
                    const iconColor = step.done ? "#fff" : isActive ? "#fff" : "#94a3b8";
                    return (
                      <div key={step.key} style={{ display: "flex", alignItems: "flex-start", gap: 14, marginBottom: idx < lifecycleSteps.length - 1 ? 14 : 0, position: "relative" }}>
                        <div style={{ width: 26, height: 26, borderRadius: 8, background: iconBg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, zIndex: 1, boxShadow: isActive ? `0 0 0 3px ${iconBg}30` : "none" }}>
                          {step.done
                            ? <CheckCircleOutlined style={{ color: iconColor, fontSize: 13 }} />
                            : isActive
                            ? <ClockCircleOutlined style={{ color: iconColor, fontSize: 13 }} />
                            : <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#cbd5e1" }} />}
                        </div>
                        <div style={{ flex: 1, paddingTop: 2 }}>
                          <Text strong style={{ fontSize: 13, color: step.done ? "#10b981" : isActive ? "#92400e" : "#64748b", display: "block", lineHeight: 1.2 }}>
                            {step.label}
                            {step.done && <CheckCircleOutlined style={{ marginLeft: 6, fontSize: 11, color: "#10b981" }} />}
                          </Text>
                          <Text style={{ fontSize: 11, color: isActive ? "#78350f" : "#94a3b8", marginTop: 1, display: "block" }}>{step.desc}</Text>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Action guidance */}
                <div style={{ marginTop: 16, padding: "12px 16px", borderRadius: 12, background: "rgba(255,255,255,0.7)", border: "1px solid rgba(245,158,11,0.12)" }}>
                  {readinessStatus.verifierMode === "external" ? (
                    <Text style={{ fontSize: 12, color: "#065f46" }}>
                      <strong>Ready!</strong> Isometric has assigned a verifier ({readinessStatus.verifierLabel}). Click <strong>Retry Submit to Isometric</strong> below to submit your GHG statement for verification.
                    </Text>
                  ) : readinessStatus.verifierMode === "self_attested" ? (
                    <Text style={{ fontSize: 12, color: "#78350f" }}>
                      <strong>Self-attested (Sandbox):</strong>{" "}
                      {readinessStatus.selfAttestedSynced
                        ? "Your attestation has been pushed to Certify as an audit Source. You can retry submission, but credit issuance is still subject to Isometric's internal verification on sandbox."
                        : "Your attestation is recorded in MinRV but not yet synced. Open the Verification & VVB step and click 'Push to Certify now' to complete the sync."}
                    </Text>
                  ) : sandboxState.isSandbox ? (
                    <Text style={{ fontSize: 12, color: "#78350f" }}>
                      <strong>Sandbox:</strong> Use the <strong>Sandbox Admin Controls</strong> above to advance the lifecycle, or go to the <strong>Verification &amp; VVB</strong> step and <strong>Self-attest</strong> to unblock submission. Neither affects production Certify behaviour.
                    </Text>
                  ) : isPreScreen ? (
                    <Text style={{ fontSize: 12, color: "#78350f" }}>
                      <strong>Current status:</strong> Isometric is pre-screening your project. Once approved, a VVB will be assigned by <em>Isometric ops</em> (this is not something MinRV or any public-API client can trigger). You'll then be able to submit your GHG statement.
                    </Text>
                  ) : isDraft ? (
                    <Text style={{ fontSize: 12, color: "#78350f" }}>
                      <strong>Action needed:</strong> Complete the Project Design questions on the{" "}
                      {projectDesignUrl ? (
                        <a href={projectDesignUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#f97316", fontWeight: 700, textDecoration: "underline" }}>
                          Isometric Certify Dashboard
                        </a>
                      ) : (
                        <strong>Isometric Certify Dashboard</strong>
                      )}
                      {" "}(LCA, Feedstock, and sections A–E) to advance your project to pre-screen.
                    </Text>
                  ) : (
                    <Text style={{ fontSize: 12, color: "#78350f" }}>
                      <strong>Next step:</strong> Complete remaining requirements on Isometric to move forward in the validation lifecycle.
                    </Text>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Retry Submit button — visible when awaiting verifier */}
          {steps.find(s => s.key === "submit")?.status === "warning" && steps.find(s => s.key === "submit")?.result?.pendingVerifier && (
            <div style={{ textAlign: "center", paddingTop: 4, paddingBottom: 12 }}>
              <Button
                type="primary"
                size="large"
                icon={<ReloadOutlined />}
                loading={retryingSubmit}
                onClick={handleRetrySubmit}
                style={{
                  borderRadius: 14,
                  padding: "0 44px",
                  height: 48,
                  background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
                  border: "none",
                  fontWeight: 800,
                  fontSize: 14,
                  boxShadow: "0 4px 16px rgba(245,158,11,0.3)",
                }}
              >
                {retryingSubmit ? "Retrying Submit..." : "Retry Submit to Isometric"}
              </Button>
            </div>
          )}

          {/* GHG Statement Report URL */}
          <div style={{ marginBottom: 16, padding: "12px 16px", borderRadius: 12, background: "rgba(248,250,252,0.8)", border: "1px solid #e2e8f0" }}>
            <Text strong style={{ fontSize: 12, color: "#334155", display: "block", marginBottom: 6 }}>
              GHG Statement Report URL
            </Text>
            <Text style={{ fontSize: 11, color: "#64748b", display: "block", marginBottom: 8 }}>
              Provide a publicly accessible URL to your GHG statement report (e.g., Google Drive, S3 link).
              The Isometric verifier needs access to this document. If left blank, a link to this platform will be used.
            </Text>
            <Input
              placeholder="https://drive.google.com/file/d/... or https://your-domain.com/report.pdf"
              value={reportUrl}
              onChange={(e) => setReportUrl(e.target.value)}
              style={{ borderRadius: 8 }}
              allowClear
            />
          </div>

          {/* Submit Button */}
          <div style={{ textAlign: "center", paddingTop: 8 }}>
            <Tooltip title={!canSubmit ? "Complete all required checklist items and ensure parameters are loaded" : "Submit validated data to Isometric for verification"}>
              <Button
                type="primary"
                size="large"
                icon={<SendOutlined />}
                loading={submitting}
                onClick={handleSubmitToIsometric}
                disabled={!canSubmit}
                style={{
                  borderRadius: 14,
                  padding: "0 52px",
                  height: 52,
                  background: canSubmit ? "linear-gradient(135deg, #FF8A3D 0%, #FF6B35 100%)" : undefined,
                  border: "none",
                  fontWeight: 800,
                  fontSize: 15,
                  boxShadow: canSubmit ? "0 4px 20px rgba(255,122,26,0.35)" : "none",
                  letterSpacing: "0.3px",
                }}
              >
                {submitting ? "Submitting to Isometric..." : "Submit to Isometric for Verification"}
              </Button>
            </Tooltip>
            {submitting && (
              <div style={{ marginTop: 12 }}>
                <Progress
                  percent={Math.round(((currentStep + 1) / steps.length) * 100)}
                  size="small"
                  strokeColor={{ "0%": "#FF8A3D", "100%": "#FF6B35" }}
                  trailColor="rgba(255,122,26,0.12)"
                  status="active"
                />
              </div>
            )}
          </div>
        </Card>

        {/* ── EXISTING GHG STATEMENTS ────────────────────────────────────── */}
        {ghgStatements.length > 0 && (
          <Card
            size="small"
            style={{ borderRadius: 20, border: "1px solid rgba(255,122,26,0.15)", boxShadow: "0 4px 20px rgba(255,122,26,0.06)" }}
            headStyle={{ background: "linear-gradient(135deg, rgba(255,122,26,0.08) 0%, rgba(255,107,53,0.04) 100%)", borderBottom: "1px solid rgba(255,122,26,0.12)", borderRadius: "20px 20px 0 0", padding: "14px 20px" }}
            title={
              <Space>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg,#FF8A3D,#FF6B35)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <AuditOutlined style={{ color: "#fff", fontSize: 15 }} />
                </div>
                <span style={{ fontWeight: 700, fontSize: 14, color: "#0f172a" }}>Existing GHG Statements</span>
                <Tag style={{ borderRadius: 8, fontWeight: 700, background: "rgba(255,122,26,0.1)", border: "1px solid rgba(255,122,26,0.3)", color: "#FF7A1A", fontSize: 12 }}>
                  {ghgStatements.length}
                </Tag>
              </Space>
            }
          >
            <Table
              dataSource={ghgStatements}
              rowKey="id"
              pagination={false}
              size="small"
              onRow={(_, idx) => ({
                style: { background: (idx ?? 0) % 2 === 0 ? "#fff" : "rgba(255,122,26,0.015)" }
              })}
              columns={[
                {
                  title: "Statement ID", dataIndex: "id", key: "id",
                  render: (id: string) => (
                    <Text code style={{ fontSize: 11, background: "rgba(255,122,26,0.06)", padding: "2px 6px", borderRadius: 4, color: "#c2410c", border: "1px solid rgba(255,122,26,0.15)" }}>
                      {id}
                    </Text>
                  ),
                },
                {
                  title: "Status", dataIndex: "status", key: "status",
                  render: (s: string) => {
                    const styleMap: Record<string, { bg: string; border: string; color: string }> = {
                      draft:                 { bg: "rgba(148,163,184,0.1)", border: "rgba(148,163,184,0.3)", color: "#64748b" },
                      submitted:             { bg: "rgba(59,130,246,0.1)",  border: "rgba(59,130,246,0.3)",  color: "#3b82f6" },
                      awaiting_verification: { bg: "rgba(59,130,246,0.1)",  border: "rgba(59,130,246,0.3)",  color: "#3b82f6" },
                      under_verification:    { bg: "rgba(245,158,11,0.1)", border: "rgba(245,158,11,0.3)", color: "#d97706" },
                      verified:              { bg: "rgba(16,185,129,0.1)", border: "rgba(16,185,129,0.3)", color: "#10b981" },
                      credits_issued:        { bg: "rgba(255,122,26,0.1)", border: "rgba(255,122,26,0.3)", color: "#FF7A1A" },
                      rejected:              { bg: "rgba(239,68,68,0.1)",  border: "rgba(239,68,68,0.3)",  color: "#ef4444" },
                      failed_verification:   { bg: "rgba(239,68,68,0.1)",  border: "rgba(239,68,68,0.3)",  color: "#ef4444" },
                    };
                    const normalizedStatus = (s || "").toLowerCase();
                    const st = styleMap[normalizedStatus] || styleMap.draft;
                    return (
                      <Tag style={{ fontSize: 11, borderRadius: 6, fontWeight: 700, background: st.bg, border: `1px solid ${st.border}`, color: st.color }}>
                        {(s || "").replace(/_/g, " ").toUpperCase()}
                      </Tag>
                    );
                  },
                },
                {
                  title: "Reporting Period", key: "period",
                  render: (_: any, r: any) => r.reporting_period_start
                    ? <Text style={{ fontSize: 12, color: "#475569" }}>{r.reporting_period_start} → {r.reporting_period_end}</Text>
                    : <Text style={{ fontSize: 12, color: "#94a3b8" }}>—</Text>,
                },
              ]}
            />
          </Card>
        )}

      {/* Proceed to Registry Hub - only visible after all steps truly finish (not warning) */}
      {steps.every((s) => s.status === "finish") && (
        <div style={{ textAlign: "center", marginTop: 24 }}>
          <Button
            type="primary"
            size="large"
            icon={<RightOutlined />}
            onClick={() => setCurrent(8)}
            style={{
              borderRadius: 12,
              padding: "0 48px",
              height: 56,
              background: "linear-gradient(135deg, #f97316 0%, #fb923c 100%)",
              border: "none",
              fontWeight: 700,
              fontSize: 16,
              minWidth: 300,
            }}
          >
            Proceed to Registry Hub
          </Button>
        </div>
      )}
    </div>
  );
};

export default IsometricSubmission;
