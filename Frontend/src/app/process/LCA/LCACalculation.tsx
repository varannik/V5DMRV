import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Card, Select, Input, Button, Table, Modal, message, Tabs, InputNumber, Form, Tag, Tooltip, Space, Badge, Typography, Alert, Progress, Collapse } from 'antd';
const { Title, Text } = Typography;
import GeochemistryModule from '../Geochemistry/GeochemistryModule';
import { deleteParameter } from '@/app/services/api/uploadCSV';
import { 
  PlusOutlined, 
  DeleteOutlined, 
  SaveOutlined, 
  CalculatorOutlined,
  ExperimentOutlined,
  ThunderboltOutlined,
  CarOutlined,
  ToolOutlined,
  AlertOutlined,
  CheckCircleOutlined,
  InfoCircleOutlined,
  ArrowRightOutlined,
  EditOutlined,
  SyncOutlined,
  GlobalOutlined,
  DashboardOutlined,
  ClusterOutlined,
  CloudUploadOutlined,
  CloudSyncOutlined,
  CloudDownloadOutlined,
  LinkOutlined,
  DownOutlined,
  RightOutlined,
} from '@ant-design/icons';
import styles from './LCACalculation.module.css';
import { useRouter } from 'next/navigation';
import { useAppContext } from '@/context/AppContext';
import apiClient from '@/app/services/schema';
import * as math from 'mathjs';
import { syncLCAToIsometric, deleteSyncedLCAEntry, getLCASyncStatus, pullIsometricLCATemplate, ensureIsometricLCAInitialized, syncLCABidirectional, syncLCAInputs } from '@/app/services/api/isometricAPI';

const { Option } = Select;
const { TextArea } = Input;

const getRemovalDateMs = (removal: any): number => {
  const completed = removal?.completedOn || removal?.completed_on || removal?.end || '';
  const started = removal?.startedOn || removal?.started_on || removal?.start || '';
  const completedMs = completed ? Date.parse(String(completed)) : NaN;
  if (!Number.isNaN(completedMs)) return completedMs;
  const startedMs = started ? Date.parse(String(started)) : NaN;
  if (!Number.isNaN(startedMs)) return startedMs;
  return -1;
};

const selectLatestRemoval = (removals: any[]): any | null => {
  if (!Array.isArray(removals) || removals.length === 0) return null;
  const sorted = [...removals].sort((a: any, b: any) => {
    const dateDiff = getRemovalDateMs(b) - getRemovalDateMs(a);
    if (dateDiff !== 0) return dateDiff;
    const aId = String(a?.id || '');
    const bId = String(b?.id || '');
    return bId.localeCompare(aId);
  });
  return sorted[0] || null;
};

interface EmissionParameter {
  parameter: string;
  description: string;
  unit: string;
  category: string;
  methodology: string;
  formula?: string;
  default_value?: number;
  activity_types?: ActivityType[];
}

interface ActivityType {
  name: string;
  description?: string;
  input_fields: InputField[];
  calculation_formula: string;
  calculation_unit?: string;
}

interface InputField {
  name: string;
  label: string;
  unit: string;
  data_type: string;
  required?: boolean;
  default_value?: number;
  emission_factor_key?: string;
  validation?: any;
}

interface EmissionEntry {
  id: string;
  parameter: string;
  category: string;
  activityType: string;
  activityData: any;
  calculatedValue: number;
  unit: string;
  notes: string;
}

interface EmissionFactors {
  electricity: any;
  transport: any;
  fuels: any;
  materials: any;
  desalination: any;
  cementIndustry: any;
}

interface ProjectLocation {
  country: string;
  emirate: string;
  projectType: string;
}

// Template input value store: rtcId_inputKey -> value
type TemplateInputValues = Record<string, number | null>;

const LCACalculation: React.FC = () => {
  const [messageApi, contextHolder] = message.useMessage();
  const router = useRouter();
  const { setCurrent } = useAppContext();
  const [selectedRegistry, setSelectedRegistry] = useState<string>('');
  const [selectedMethodology, setSelectedMethodology] = useState<string>('');
  const [projectInfo, setProjectInfo] = useState<any>({});
  const [availableEmissions, setAvailableEmissions] = useState<EmissionParameter[]>([]);
  const [selectedEmissions, setSelectedEmissions] = useState<string[]>([]);
  const [emissionEntries, setEmissionEntries] = useState<EmissionEntry[]>([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [currentParameter, setCurrentParameter] = useState<EmissionParameter | null>(null);
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [editingEntry, setEditingEntry] = useState<EmissionEntry | null>(null);
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [entryToDelete, setEntryToDelete] = useState<EmissionEntry | null>(null);

  const [manualInputForm] = Form.useForm();
  const [manualSelectedParameter, setManualSelectedParameter] = useState<string>('');

  const [emissionFactors, setEmissionFactors] = useState<EmissionFactors | null>(null);
  const [projectLocation, setProjectLocation] = useState<ProjectLocation>({
    country: 'UAE',
    emirate: 'Fujairah',
    projectType: 'cement_co2_capture'
  });
  const [loadingFactors, setLoadingFactors] = useState(false);
  const [factorsLoaded, setFactorsLoaded] = useState(false);

  const [availableCountries, setAvailableCountries] = useState<string[]>([]);
  const [availableEmirates, setAvailableEmirates] = useState<string[]>([]);
  const [projectTypes, setProjectTypes] = useState<any[]>([]);

  // Isometric sync state
  const [isIsometricConnected, setIsIsometricConnected] = useState(false);
  const [isometricProjectId, setIsometricProjectId] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<Record<string, { datapointId: string; componentId: string | null; co2eKg: number | null; syncedAt: string }>>({});
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string>('');

  // Isometric LCA template state
  const [lcaTemplate, setLcaTemplate] = useState<any>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [templateInputValues, setTemplateInputValues] = useState<TemplateInputValues>({});
  const [isPushingSyncInputs, setIsPushingSyncInputs] = useState(false);
  const [lcaInitStatus, setLcaInitStatus] = useState<any>(null);
  const [isPreparingTemplate, setIsPreparingTemplate] = useState(false);
  // lastEnsureAttemptProjectId removed — retry guard is now handled by isPreparingTemplate

  const templateStorageKey = useMemo(
    () => `lcaTemplateInputValues:${isometricProjectId || 'default'}`,
    [isometricProjectId]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(templateStorageKey);
      setTemplateInputValues(saved ? JSON.parse(saved) : {});
    } catch {
      setTemplateInputValues({});
    }
  }, [templateStorageKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (Object.keys(templateInputValues).length > 0) {
      localStorage.setItem(templateStorageKey, JSON.stringify(templateInputValues));
    } else {
      localStorage.removeItem(templateStorageKey);
    }
  }, [templateInputValues, templateStorageKey]);

  useEffect(() => {
    setLcaTemplate(null);
    setLcaInitStatus(null);
    setSyncError('');
  }, [isometricProjectId]);

  const loadIsometricInfo = useCallback(() => {
    const connected = localStorage.getItem('isometricConnected') === 'true';
    const isoProjectId = localStorage.getItem('isometricProjectId') || '';
    setIsIsometricConnected(connected);
    setIsometricProjectId(isoProjectId);
    return { connected, isoProjectId };
  }, []);

  const sanitizeTemplatePayload = useCallback((payload: any) => {
    if (!payload?.templates || !Array.isArray(payload.templates)) {
      return payload;
    }

    const seen = new Set<string>();
    const templates = payload.templates.filter((tmpl: any, index: number) => {
      const structureSignature = JSON.stringify(
        (tmpl?.groups || []).map((group: any) => ({
          name: group?.name || '',
          components: (group?.components || []).map((comp: any) => ({
            name: comp?.displayName || '',
            blueprintKey: comp?.blueprintKey || '',
            inputs: (comp?.inputs || []).map((inp: any) => inp?.inputKey || ''),
          })),
        }))
      );

      const signature = `${tmpl?.name || 'template'}::${structureSignature || tmpl?.id || index}`;
      if (seen.has(signature)) {
        return false;
      }
      seen.add(signature);
      return true;
    });

    return {
      ...payload,
      templates,
    };
  }, []);

  const normalizeLcaComponents = useCallback((components: any[] = []) => {
    const byRtc = new Map<string, any>();
    for (const comp of components || []) {
      const rtcId = comp?.removalTemplateComponentId || comp?.removal_template_component_id || null;
      if (!rtcId) continue;
      const existing = byRtc.get(rtcId);
      if (!existing) {
        byRtc.set(rtcId, comp);
        continue;
      }
      // Prefer rows that already have computed co2e from Isometric
      if ((existing?.co2eKg == null || Number.isNaN(Number(existing?.co2eKg))) && comp?.co2eKg != null) {
        byRtc.set(rtcId, comp);
      }
    }
    return Array.from(byRtc.values());
  }, []);

  const BLUEPRINT_FORMULAS: Record<string, (v: Record<string, number>) => number> = useMemo(() => ({
    electricity_ratio_based_emissions: (v) => v.carbon_intensity * v.energy * v.mass_feedstock,
    grid_electricity_use: (v) => v.electricity_use * v.grid_carbon_intensity,
    specific_volume_based_emissions: (v) => v.emissions_factor * v.volume_material_per_mass * v.feedstock_mass * 1000,
    transport: (v) => v.carbon_intensity * v.distance * v.mass / 1_000_000,
    fuel_usage_by_volume: (v) => v.fuel_combustion_carbon_intensity * v.volume_of_fuel,
    off_platform_sequestration: (v) => v.off_platform_sequestration,
    mass_based_ci_emissions: (v) => v.carbon_intensity * v.mass,
    distance_based_ci_emissions: (v) => v.carbon_intensity * v.distance,
  }), []);

  const computeComponentEstimateKg = useCallback((comp: any, inputValues: TemplateInputValues): number | null => {
    const formula = BLUEPRINT_FORMULAS[comp?.blueprintKey];
    if (!formula) return null;
    const vals: Record<string, number> = {};
    for (const inp of (comp?.inputs || [])) {
      const key = inp.inputKey || inp.input_key;
      const userVal = inputValues[`${comp.id}_${key}`];
      const isoVal = inp.currentValue?.magnitude;
      const mag = userVal ?? isoVal ?? null;
      if (mag == null || isNaN(Number(mag))) return null;
      vals[key] = Number(mag);
    }
    try {
      const result = formula(vals);
      return Number.isFinite(result) ? result : null;
    } catch {
      return null;
    }
  }, [BLUEPRINT_FORMULAS]);

  // Sync Isometric removal + LCA data to liveIntelligentParams (for DQR page)
  const syncIsometricToDQR = useCallback((sanitizedData: any) => {
    try {
      const removals = sanitizedData.removals || [];
      const timestamp = new Date().toISOString();
      const existing = localStorage.getItem('liveIntelligentParams');
      let current: any = { rows: [], updatedAt: timestamp };
      if (existing) { try { current = JSON.parse(existing); } catch { /* keep default */ } }

      const bestRemoval = selectLatestRemoval(removals);
      const bestNetKg = bestRemoval ? (bestRemoval.co2eNetRemovedKg || 0) : 0;
      const bestNetTonnes = bestNetKg / 1000;
      const bestNoDiscKg = bestRemoval ? (bestRemoval.co2eNetRemovedWithoutDiscountKg || 0) : 0;
      const bestNoDiscTonnes = bestNoDiscKg / 1000;
      const selectedRemovalMeta = JSON.stringify({
        selectionStrategy: 'latest_vintage',
        selectedRemovalId: bestRemoval?.id || null,
        selectedVintageStart: bestRemoval?.startedOn || null,
        selectedVintageEnd: bestRemoval?.completedOn || null,
      });

      const keepRows = (current.rows || []).filter((r: any) => {
        const s = (r.SOURCE || r.source || '').toUpperCase();
        return s !== 'ISOMETRIC_REMOVAL' && s !== 'LCA_CALCULATION';
      });

      const isoRows: any[] = [
        { PARAMETER: 'isometric_net_removal_kg', VALUE: bestNetKg, UNIT: 'kg', SOURCE: 'ISOMETRIC_REMOVAL', DATA_CATEGORY: 'Net Removal', TIMESTAMP: timestamp, confidence: 1.0, METADATA: selectedRemovalMeta },
        { PARAMETER: 'isometric_net_removal_tonnes', VALUE: bestNetTonnes, UNIT: 'tCO2', SOURCE: 'ISOMETRIC_REMOVAL', DATA_CATEGORY: 'Net Removal', TIMESTAMP: timestamp, confidence: 1.0, METADATA: selectedRemovalMeta },
        { PARAMETER: 'isometric_net_removal_no_discount_kg', VALUE: bestNoDiscKg, UNIT: 'kg', SOURCE: 'ISOMETRIC_REMOVAL', DATA_CATEGORY: 'Net Removal', TIMESTAMP: timestamp, confidence: 1.0, METADATA: selectedRemovalMeta },
        { PARAMETER: 'isometric_net_removal_no_discount_tonnes', VALUE: bestNoDiscTonnes, UNIT: 'tCO2', SOURCE: 'ISOMETRIC_REMOVAL', DATA_CATEGORY: 'Net Removal', TIMESTAMP: timestamp, confidence: 1.0, METADATA: selectedRemovalMeta },
      ];

      // Sync vintage dates from best removal
      if (bestRemoval?.startedOn) {
        isoRows.push({ PARAMETER: 'isometric_removal_vintage_start', VALUE: bestRemoval.startedOn, UNIT: '', SOURCE: 'ISOMETRIC_REMOVAL', DATA_CATEGORY: 'Vintage', TIMESTAMP: timestamp, confidence: 1.0, METADATA: selectedRemovalMeta });
      }
      if (bestRemoval?.completedOn) {
        isoRows.push({ PARAMETER: 'isometric_removal_vintage_end', VALUE: bestRemoval.completedOn, UNIT: '', SOURCE: 'ISOMETRIC_REMOVAL', DATA_CATEGORY: 'Vintage', TIMESTAMP: timestamp, confidence: 1.0, METADATA: selectedRemovalMeta });
      }

      // Sync all removals as a JSON blob for the DQR per-removal breakdown
      if (removals.length > 0) {
        isoRows.push({
          PARAMETER: 'isometric_all_removals',
          VALUE: JSON.stringify(removals.map((r: any) => ({
            id: r.id, netKg: r.co2eNetRemovedKg || 0, noDiscKg: r.co2eNetRemovedWithoutDiscountKg || 0,
            start: r.startedOn || '', end: r.completedOn || '', refId: r.supplierReferenceId || '',
          }))),
          UNIT: 'json', SOURCE: 'ISOMETRIC_REMOVAL', DATA_CATEGORY: 'Removal Breakdown', TIMESTAMP: timestamp, confidence: 1.0,
        });
      }

      // Build frontend estimate map from template components + templateInputValues
      const frontendEstimateMap = new Map<string, number>();
      for (const tmpl of (sanitizedData.templates || [])) {
        for (const group of (tmpl.groups || [])) {
          for (const comp of (group.components || [])) {
            const est = computeComponentEstimateKg(comp, templateInputValues);
            if (est !== null) frontendEstimateMap.set(comp.id, est);
          }
        }
      }

      const allComps = normalizeLcaComponents(sanitizedData.existingComponents || []);
      const lcaRows = allComps.map((c: any) => {
        const feEstimate = frontendEstimateMap.get(c.removalTemplateComponentId) ?? null;
        const effectiveKg = c.co2eKg ?? c.localEstimateKg ?? feEstimate;
        const isApi = c.co2eKg != null;
        const isEstimate = !isApi && effectiveKg != null;
        return {
          PARAMETER: c.displayName || c.blueprintKey,
          VALUE: effectiveKg != null ? effectiveKg / 1000 : 0,
          UNIT: 'tCO2e',
          DATA_CATEGORY: 'LCA Emissions',
          SOURCE: 'LCA_CALCULATION',
          confidence: isApi ? 1.0 : isEstimate ? 0.8 : 0.5,
          calculationMethod: isApi ? 'Isometric Template LCA' : isEstimate ? 'Local estimate from inputs' : 'Pending Isometric calculation',
          TIMESTAMP: timestamp,
          METADATA: JSON.stringify({ isometricTemplate: true, componentId: c.id, co2eKg: c.co2eKg, localEstimateKg: effectiveKg, valueSource: isApi ? 'isometric_api' : isEstimate ? 'local_estimate' : 'pending_isometric' }),
        };
      });

      current.rows = [...keepRows, ...isoRows, ...lcaRows];
      current.updatedAt = timestamp;
      localStorage.setItem('liveIntelligentParams', JSON.stringify(current));
      window.dispatchEvent(new CustomEvent('lcaDataUpdated', { detail: { lcaParams: lcaRows.length + isoRows.length, timestamp, action: 'isometric_removal_sync' } }));
    } catch (err) {
      console.error('Error syncing Isometric data to diagnostics:', err);
    }
  }, [normalizeLcaComponents, templateStorageKey, templateInputValues, computeComponentEstimateKg]);

  const fetchLCATemplate = useCallback(async (projectId?: string): Promise<any> => {
    const pid = projectId || isometricProjectId;
    if (!pid) {
      console.warn('[fetchLCATemplate] Skipped — no projectId available. isometricProjectId:', isometricProjectId);
      return null;
    }
    setLoadingTemplate(true);
    setIsPreparingTemplate(false);
    try {
      const res = await pullIsometricLCATemplate(pid);
      if (res?.success && res.data) {
        const sanitizedData = sanitizeTemplatePayload(res.data);
        const hasTemplates = (sanitizedData.templates || []).length > 0;
        setLcaTemplate(sanitizedData);
        setLcaInitStatus({
          lcaStatus: sanitizedData.lcaStatus || (hasTemplates ? 'ready' : 'empty'),
          fallbackDestination: sanitizedData.fallbackDestination || 'removal_data',
          projectName: sanitizedData.projectName || null,
        });

        syncIsometricToDQR(sanitizedData);

        if (!hasTemplates) {
          setTemplateInputValues({});
          setIsPreparingTemplate(true);
          try {
            const ensureRes = await ensureIsometricLCAInitialized(pid);
            if (ensureRes?.success && ensureRes.data) {
              setLcaInitStatus(ensureRes.data);
              if (ensureRes.data.initialized) {
                const secondPull = await pullIsometricLCATemplate(pid);
                if (secondPull?.success && secondPull.data) {
                  const sanitized2 = sanitizeTemplatePayload(secondPull.data);
                  setLcaTemplate(sanitized2);
                  setLcaInitStatus({
                    lcaStatus: sanitized2.lcaStatus || 'ready',
                    fallbackDestination: sanitized2.fallbackDestination || 'removal_data',
                    projectName: sanitized2.projectName || null,
                  });
                  syncIsometricToDQR(sanitized2);
                  if ((sanitized2.templates || []).length > 0) {
                    return sanitized2;
                  }
                }
              }
            }
            // Retry with exponential backoff (3 attempts: 2s, 4s, 8s)
            const delays = [2000, 4000, 8000];
            for (const delay of delays) {
              await new Promise(resolve => setTimeout(resolve, delay));
              const retryPull = await pullIsometricLCATemplate(pid);
              if (retryPull?.success && retryPull.data) {
                const sanitizedRetry = sanitizeTemplatePayload(retryPull.data);
                if ((sanitizedRetry.templates || []).length > 0) {
                  setLcaTemplate(sanitizedRetry);
                  setLcaInitStatus({
                    lcaStatus: sanitizedRetry.lcaStatus || 'ready',
                    fallbackDestination: sanitizedRetry.fallbackDestination || 'removal_data',
                    projectName: sanitizedRetry.projectName || null,
                  });
                  syncIsometricToDQR(sanitizedRetry);
                  return sanitizedRetry;
                }
              }
            }
          } catch (err) {
            console.warn('Could not auto-prepare Isometric template:', err);
          } finally {
            setIsPreparingTemplate(false);
          }
          return null;
        }

        // Pre-fill input values from existing datapoints
        const prefilled: TemplateInputValues = {};
        for (const tmpl of (sanitizedData.templates || [])) {
          for (const group of (tmpl.groups || [])) {
            for (const comp of (group.components || [])) {
              for (const inp of (comp.inputs || [])) {
                const key = `${comp.id}_${inp.inputKey}`;
                if (inp.currentValue?.magnitude !== undefined && inp.currentValue?.magnitude !== null) {
                  prefilled[key] = inp.currentValue.magnitude;
                }
              }
            }
          }
        }
        setTemplateInputValues(prev => ({ ...prev, ...prefilled }));
        return sanitizedData;
      }
    } catch (err) {
      console.warn('Could not fetch LCA template:', err);
    } finally {
      setLoadingTemplate(false);
    }
    return null;
  }, [isometricProjectId, sanitizeTemplatePayload, syncIsometricToDQR]);

  const fetchSyncStatus = useCallback(async (localProjectId?: string) => {
    try {
      const pid = localProjectId || projectInfo.subprojectId;
      if (!pid) return;
      const res = await getLCASyncStatus(pid);
      if (res?.success && res.data) {
        setSyncStatus(res.data);
      }
    } catch (err) {
      // Status is informational
    }
  }, [projectInfo.subprojectId]);

  // Push filled template inputs to Isometric
  const handlePushTemplateInputs = useCallback(async () => {
    if (!isometricProjectId || !lcaTemplate) return;

    const inputsToSync: any[] = [];
    let hasNewValues = false;
    const incompleteComponents: { name: string; group: string; missing: string[] }[] = [];

    for (const tmpl of (lcaTemplate.templates || [])) {
      for (const group of (tmpl.groups || [])) {
        for (const comp of (group.components || [])) {
          const allInputs = comp.inputs || [];
          const compHasNewInput = allInputs.some((inp: any) => {
            const key = `${comp.id}_${inp.inputKey}`;
            const val = templateInputValues[key];
            return val !== null && val !== undefined && val !== 0 && !isNaN(val);
          });
          if (!compHasNewInput) continue;
          hasNewValues = true;

          const missing: string[] = [];
          const readyInputs: any[] = [];
          for (const inp of allInputs) {
            const key = `${comp.id}_${inp.inputKey}`;
            const userVal = templateInputValues[key];
            const existingVal = inp.currentValue?.magnitude;
            const finalVal = (userVal !== null && userVal !== undefined && !isNaN(userVal)) ? userVal : existingVal;
            if (finalVal === null || finalVal === undefined) {
              missing.push(inp.displayName || inp.inputKey);
            } else {
              readyInputs.push({
                rtcId: comp.id,
                blueprintKey: comp.blueprintKey,
                inputKey: inp.inputKey,
                displayName: inp.displayName,
                value: finalVal,
                unit: inp.unit || 'kg',
                quantityKind: inp.quantityKind,
                componentDisplayName: comp.displayName,
                compatibleUnit: inp.compatibleUnit,
                datapointId: inp.datapointId,
              });
            }
          }

          if (missing.length > 0) {
            incompleteComponents.push({ name: comp.displayName || comp.blueprintKey, group: group.name, missing });
          } else {
            inputsToSync.push(...readyInputs);
          }
        }
      }
    }

    if (!hasNewValues) {
      messageApi.warning('No input values to sync. Fill in at least one input first.');
      return;
    }

    if (incompleteComponents.length > 0 && inputsToSync.length === 0) {
      Modal.warning({
        title: 'All Inputs Required for Isometric LCA',
        width: 600,
        content: (
          <div style={{ maxHeight: 400, overflow: 'auto' }}>
            <p style={{ marginBottom: 12 }}>Isometric requires <strong>all inputs</strong> for each component to be filled before syncing. The following components have missing inputs:</p>
            {incompleteComponents.map((ic, idx) => (
              <div key={idx} style={{ marginBottom: 12, padding: '10px 14px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#c2410c' }}>{ic.group} &rarr; {ic.name}</div>
                <div style={{ fontSize: 12, color: '#9a3412', marginTop: 4 }}>Missing: {ic.missing.join(', ')}</div>
              </div>
            ))}
            <p style={{ marginTop: 12, fontSize: 12, color: '#64748b' }}>Please fill in all inputs for each component, then try again.</p>
          </div>
        ),
      });
      return;
    }

    if (incompleteComponents.length > 0) {
      Modal.confirm({
        title: 'Some Components Have Missing Inputs',
        width: 600,
        content: (
          <div style={{ maxHeight: 400, overflow: 'auto' }}>
            <p style={{ marginBottom: 12 }}>The following components will be <strong>skipped</strong> because they have missing inputs (Isometric requires all inputs per component):</p>
            {incompleteComponents.map((ic, idx) => (
              <div key={idx} style={{ marginBottom: 12, padding: '10px 14px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#c2410c' }}>{ic.group} &rarr; {ic.name}</div>
                <div style={{ fontSize: 12, color: '#9a3412', marginTop: 4 }}>Missing: {ic.missing.join(', ')}</div>
              </div>
            ))}
            <p style={{ marginTop: 12 }}><strong>{inputsToSync.length}</strong> inputs from complete components will be synced. Continue?</p>
          </div>
        ),
        okText: 'Sync Complete Components',
        cancelText: 'Go Back & Fill Missing',
        onOk: () => doSync(inputsToSync),
      });
      return;
    }

    await doSync(inputsToSync);
  }, [isometricProjectId, lcaTemplate, templateInputValues, messageApi, fetchLCATemplate]);

  const doSync = useCallback(async (inputsToSync: any[]) => {
    setIsPushingSyncInputs(true);
    try {
      const startDate = localStorage.getItem('projectStartDate') || new Date().toISOString();
      const endDate = localStorage.getItem('projectEndDate') || new Date().toISOString();
      const templateId = lcaTemplate?.templates?.[0]?.id;
      if (!templateId || lcaInitStatus?.lcaStatus !== 'ready') {
        messageApi.error('Project LCA template is not initialized in Isometric. Load it once in Certify, then continue in MinRV.');
        return;
      }

      const result = await syncLCAInputs({
        isometricProjectId,
        templateId,
        inputs: inputsToSync,
        periodStart: startDate,
        periodEnd: endDate,
      });

      if (result?.success) {
        const { synced = [], errors: syncErrors = [], patchedComponents = [] } = result.data || {};
        const isPartial = Boolean(result.partial || result.data?.partial);
        if (isPartial || syncErrors.length > 0) {
          messageApi.warning(`${synced.length} inputs synced, ${syncErrors.length} failed`);
          setSyncError(syncErrors.map((e: any) => `${e.inputKey || e.step || 'sync'}: ${e.error}`).join('; '));
        } else {
          messageApi.success(`${synced.length} inputs synced to Isometric LCA!`);
          setSyncError('');
        }
        if (patchedComponents.length > 0) {
          console.log('LCA sync patched components', patchedComponents);
        }
        await fetchLCATemplate(isometricProjectId);
      } else {
        const serverErrors = result?.data?.errors || [];
        if (serverErrors.length > 0) {
          setSyncError(serverErrors.map((e: any) => `${e.inputKey || e.step || 'sync'}: ${e.error}`).join('; '));
        }
        messageApi.error(result?.message || 'Sync failed');
      }
    } catch (err: any) {
      messageApi.error(`Sync failed: ${err.message || 'Unknown error'}`);
      setSyncError(err.message || 'Unknown error');
    } finally {
      setIsPushingSyncInputs(false);
    }
  }, [isometricProjectId, lcaTemplate, lcaInitStatus, messageApi, fetchLCATemplate]);

  // Legacy sync for the manual entries
  const handleSyncToIsometric = useCallback(async () => {
    if (!isometricProjectId) {
      messageApi.warning('No Isometric project linked. Please import a project first.');
      return;
    }
    if (emissionEntries.length === 0) {
      messageApi.warning('No LCA entries to sync.');
      return;
    }
    setIsSyncing(true);
    setSyncError('');
    try {
      const startDate = localStorage.getItem('projectStartDate') || new Date().toISOString();
      const endDate = localStorage.getItem('projectEndDate') || new Date().toISOString();
      const result = await syncLCABidirectional({
        isometricProjectId,
        lcaEntries: emissionEntries,
        projectStartDate: startDate,
        projectEndDate: endDate,
      });
      if (result?.success) {
        const { synced = [], errors: syncErrors = [], deleted: syncDeleted = [] } = result.data || {};
        const opsCount = synced.filter((s: any) => !s.isProjectEmission).length;
        const projCount = synced.filter((s: any) => s.isProjectEmission).length;
        let msg = '';
        if (opsCount > 0) msg += `${opsCount} synced to LCA tab. `;
        if (projCount > 0) msg += `${projCount} synced to Project Emissions. `;
        if (syncDeleted.length > 0) msg += `${syncDeleted.length} old entries cleaned up. `;
        if (syncErrors.length > 0) msg += `${syncErrors.length} failed.`;
        if (syncErrors.length > 0) {
          messageApi.warning(msg.trim());
          setSyncError(syncErrors.map((e: any) => `${e.parameter}: ${e.error}`).join('; '));
        } else {
          messageApi.success(msg.trim() || 'All entries synced to Isometric!');
        }
        await fetchSyncStatus();
        await fetchLCATemplate(isometricProjectId);
      } else {
        messageApi.error(result?.message || 'Sync failed');
        setSyncError(result?.message || 'Unknown error');
      }
    } catch (err: any) {
      messageApi.error(`Sync failed: ${err.message || 'Unknown error'}`);
      setSyncError(err.message || 'Unknown error');
    } finally {
      setIsSyncing(false);
    }
  }, [isometricProjectId, emissionEntries, messageApi, fetchSyncStatus, fetchLCATemplate]);

  const fetchReferenceData = async () => {
    try {
      const data = await apiClient<{ success: boolean; countries?: string[]; emirates?: string[]; projectTypes?: any[] }>('lca/reference-data');
      if (data.success) {
        setAvailableCountries(data.countries || []);
        setAvailableEmirates(data.emirates || []);
        setProjectTypes(data.projectTypes || []);
      }
    } catch (error) {
      console.error('Error fetching reference data:', error);
    }
  };

  const loadEmissionFactors = async (country: string, emirate: string, projectType: string, methodology?: string) => {
    const meth = methodology || selectedMethodology;
    if (!meth) return;

    setLoadingFactors(true);
    try {
      const params = new URLSearchParams({
        country,
        emirate,
        projectType,
        methodology: meth,
      });
      const data = await apiClient<{ factors?: EmissionFactors | null }>(
        `lca/emission-factors-for-project?${params.toString()}`
      );
      setEmissionFactors(data.factors || null);
      setFactorsLoaded(!!data.factors);
      setTimeout(() => messageApi.success(`Loaded emission factors for ${country}${emirate ? '/' + emirate : ''}`), 0);
    } catch (error) {
      setFactorsLoaded(false);
    } finally {
      setLoadingFactors(false);
    }
  };

  const loadProjectConfig = async (subprojectId: string) => {
    try {
      const data = await apiClient<{ config?: ProjectLocation }>(`lca/config/${subprojectId}`);
      if (data.config) {
        setProjectLocation(data.config);
        localStorage.setItem('lca_project_location', JSON.stringify(data.config));
        return data.config;
      }
    } catch (error) {
      console.error('Error loading project config:', error);
    }
    return null;
  };

  const saveProjectConfig = async (subprojectId: string, location: ProjectLocation) => {
    try {
      await apiClient('lca/config', {
        method: 'POST',
        body: JSON.stringify({ subprojectId, ...location }),
      });
    } catch (error) {
      console.error('Error saving project config:', error);
    }
  };

  const loadSavedEntries = async (subprojectId: string, methodology: string) => {
    try {
      const data = await apiClient<{ emissionEntries?: EmissionEntry[] }>(
        `lca/data/${subprojectId}?methodology=${encodeURIComponent(methodology)}`
      );
      if (data.emissionEntries) {
        setEmissionEntries(data.emissionEntries);
        const storageKey = `lca_emissions_${subprojectId}_${methodology}`;
        localStorage.setItem(storageKey, JSON.stringify(data.emissionEntries));
      }
    } catch (error) {
      console.error('Error loading saved entries:', error);
    }
  };

  const loadEmissionParameters = async (registry: string, methodology: string) => {
    if (!methodology) return;
    try {
      setLoading(true);
      const params = new URLSearchParams({ registry, methodology });
      const data = await apiClient<{ parameters?: EmissionParameter[] }>(`lca/emission-parameters?${params.toString()}`);
      if (data.parameters && data.parameters.length > 0) {
        setAvailableEmissions(data.parameters);
      }
    } catch (error: any) {
      console.error('Error loading emission parameters:', error);
    } finally {
      setLoading(false);
    }
  };

  const saveLCAEntries = async (entries: EmissionEntry[]) => {
    if (!projectInfo.subprojectId || !selectedMethodology) return;
    await apiClient('lca/save', {
      method: 'POST',
      body: JSON.stringify({
        subprojectId: projectInfo.subprojectId,
        projectId: projectInfo.projectId,
        methodology: selectedMethodology,
        registry: selectedRegistry,
        emissionEntries: entries,
      }),
    });
    const storageKey = `lca_emissions_${projectInfo.subprojectId}_${selectedMethodology}`;
    localStorage.setItem(storageKey, JSON.stringify(entries));
  };

  useEffect(() => {
    const registry = localStorage.getItem('selectedRegistry') || localStorage.getItem('verifiedRegistry');
    const methodology = localStorage.getItem('selectedMethodology') || localStorage.getItem('methodology');
    const projectName = localStorage.getItem('projectname');
    const subprojectName = localStorage.getItem('subprojectname');
    const projectId = localStorage.getItem('selectedProjectId');
    const subprojectId = localStorage.getItem('selectedSubprojectId');

    setSelectedRegistry(registry || '');
    setSelectedMethodology(methodology || '');
    setProjectInfo({
      projectName: projectName || 'N/A',
      subprojectName: subprojectName || 'N/A',
      projectId,
      subprojectId
    });

    const init = async () => {
      const isoInfo = loadIsometricInfo();
      // No guard to reset — fetchLCATemplate retries on every call
      await fetchReferenceData();
      if (subprojectId) {
        const config = await loadProjectConfig(subprojectId);
        const location = config || projectLocation;
        if (methodology) {
          await loadSavedEntries(subprojectId, methodology);
          await loadEmissionParameters(registry || '', methodology);
          await loadEmissionFactors(location.country, location.emirate, location.projectType, methodology);
        }
        await fetchSyncStatus(subprojectId);
      }
      // Auto-load Isometric template (works even without subprojectId)
      if (isoInfo.isoProjectId) {
        await fetchLCATemplate(isoInfo.isoProjectId);
      }
    };

    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const calculateEmissionFromFormula = (parameter: EmissionParameter, formData: any): number => {
    const { activityType, ...data } = formData;
    if (!parameter || !parameter.activity_types || !activityType) return data.directValue || 0;
    const selectedActivity = parameter.activity_types.find((act: ActivityType) => act.name === activityType);
    if (!selectedActivity || !selectedActivity.calculation_formula) return data.directValue || 0;
    try {
      const scope: Record<string, number> = {};
      for (const [key, value] of Object.entries(data)) scope[key] = parseFloat(value as string) || 0;
      const result = math.evaluate(selectedActivity.calculation_formula, scope);
      return typeof result === 'number' && !isNaN(result) ? result : 0;
    } catch (error) {
      return 0;
    }
  };

  const syncToDataValidation = async (entries: EmissionEntry[]) => {
    try {
      const timestamp = new Date().toISOString();
      const sourceTag = 'LCA_MANUAL';
      const lcaParameters = entries.map(entry => ({
        PARAMETER: entry.parameter,
        VALUE: entry.calculatedValue,
        UNIT: entry.unit,
        DATA_CATEGORY: entry.category,
        SOURCE: sourceTag,
        confidence: 1.0,
        calculationMethod: 'LCA Calculation',
        METADATA: { 
          activityType: entry.activityType, 
          calculatedAt: timestamp,
          notes: entry.notes
        }
      }));

      if (projectInfo.subprojectId && selectedMethodology) {
        await apiClient('intelligent-parameters/save', {
          method: 'POST',
          body: JSON.stringify({
            subprojectId: projectInfo.subprojectId,
            projectId: projectInfo.projectId,
            methodologyCode: selectedMethodology,
            parameters: lcaParameters,
          }),
        });
      }

      const existingParams = localStorage.getItem('liveIntelligentParams');
      let currentParams: any = { rows: [], subprojectId: projectInfo.subprojectId, methodology: selectedMethodology, updatedAt: timestamp };
      if (existingParams) { try { currentParams = JSON.parse(existingParams); } catch { /* keep default */ } }
      const nonManualLCA = (currentParams.rows || []).filter((r: any) => {
        const src = (r.SOURCE || r.source || '').toUpperCase();
        return src !== 'LCA_MANUAL' && src !== 'LCA_CALCULATION';
      });
      
      const formattedForLS = lcaParameters.map(p => ({
        ...p,
        TIMESTAMP: timestamp,
        PROJECT_ID: projectInfo.projectId,
        SUBPROJECT_ID: projectInfo.subprojectId,
        METHODOLOGY_CODE: selectedMethodology,
        METADATA: JSON.stringify(p.METADATA)
      }));

      currentParams.rows = [...nonManualLCA, ...formattedForLS];
      localStorage.setItem('liveIntelligentParams', JSON.stringify(currentParams));
      window.dispatchEvent(new CustomEvent('lcaDataUpdated', { detail: { lcaParams: lcaParameters.length, timestamp, action: 'add/update' } }));
    } catch (error) {
      console.error('Error syncing to data validation:', error);
    }
  };

  const handleAddEmission = async () => {
    try {
      const values = await form.validateFields();
      if (!currentParameter) return;
      const calculatedValue = calculateEmissionFromFormula(currentParameter, values);
      const newEntry: EmissionEntry = {
        id: Date.now().toString(),
        parameter: currentParameter.parameter,
        category: currentParameter.category,
        activityType: values.activityType,
        activityData: values,
        calculatedValue,
        unit: currentParameter.unit,
        notes: values.notes || ''
      };
      const updatedEntries = [...emissionEntries, newEntry];
      setEmissionEntries(updatedEntries);
      
      if (projectInfo.subprojectId && selectedMethodology) {
        await saveLCAEntries(updatedEntries);
      }
      
      syncToDataValidation(updatedEntries);
      messageApi.success(`Added ${currentParameter.parameter}`);
      setIsModalVisible(false);
      form.resetFields();
      setIsSaved(false);
    } catch (error) {}
  };

  const handleUpdateEmission = async () => {
    try {
      const values = await form.validateFields();
      if (!editingEntry || !currentParameter) return;
      const calculatedValue = calculateEmissionFromFormula(currentParameter, values);
      const updatedEntry: EmissionEntry = { ...editingEntry, activityType: values.activityType, activityData: values, calculatedValue, notes: values.notes || '' };
      const updatedEntries = emissionEntries.map(entry => entry.id === editingEntry.id ? updatedEntry : entry);
      setEmissionEntries(updatedEntries);
      
      if (projectInfo.subprojectId && selectedMethodology) {
        await saveLCAEntries(updatedEntries);
      }
      
      syncToDataValidation(updatedEntries);
      messageApi.success(`Updated ${currentParameter.parameter}`);
      setIsEditModalVisible(false);
      setEditingEntry(null);
      form.resetFields();
      setIsSaved(false);
    } catch (error) {}
  };

  const confirmDelete = async () => {
    if (!entryToDelete) return;
    const updatedEntries = emissionEntries.filter(entry => entry.id !== entryToDelete.id);
    setEmissionEntries(updatedEntries);
    
    try {
      if (projectInfo.subprojectId && selectedMethodology) {
        await saveLCAEntries(updatedEntries);
      }
    } catch (error) {
      console.warn('Error saving after delete:', error);
    }
    
    if (projectInfo.subprojectId && entryToDelete.parameter) {
      try {
        await deleteParameter(projectInfo.subprojectId, entryToDelete.parameter);
        await deleteParameter(projectInfo.subprojectId, 'E_project');
      } catch (error) { /* ignore */ }

      if (isIsometricConnected && isometricProjectId) {
        try {
          await deleteSyncedLCAEntry({
            localProjectId: projectInfo.subprojectId,
            parameterName: entryToDelete.parameter,
            isometricProjectId,
          });
          setSyncStatus(prev => {
            const next = { ...prev };
            delete next[entryToDelete!.parameter];
            return next;
          });
          messageApi.info(`Deleted ${entryToDelete.parameter} from Isometric`);
        } catch (err) {
          console.warn('Could not delete from Isometric:', err);
        }
      }
    }
    syncToDataValidation(updatedEntries);
    messageApi.success(`Deleted ${entryToDelete.parameter}`);
    setIsSaved(false);
    setIsDeleteModalVisible(false);
    setEntryToDelete(null);
  };

  const handleDirectManualInput = async () => {
    try {
      const values = await manualInputForm.validateFields();
      const selectedParam = availableEmissions.find(p => p.parameter === values.parameter);
      if (!selectedParam) return;
      const newEntry: EmissionEntry = {
        id: Date.now().toString(),
        parameter: selectedParam.parameter,
        category: selectedParam.category,
        activityType: 'direct_manual_input',
        activityData: { directValue: values.value, notes: values.notes || '' },
        calculatedValue: values.value,
        unit: selectedParam.unit,
        notes: values.notes || 'Direct manual input'
      };
      const updatedEntries = [...emissionEntries, newEntry];
      setEmissionEntries(updatedEntries);
      
      if (projectInfo.subprojectId && selectedMethodology) {
        await saveLCAEntries(updatedEntries);
      }
      
      syncToDataValidation(updatedEntries);
      messageApi.success(`Added ${selectedParam.parameter}`);
      manualInputForm.resetFields();
      setManualSelectedParameter('');
      setIsSaved(false);
    } catch (error) {}
  };

  const handleLocationChange = (type: string, value: string) => {
    const newLocation = { ...projectLocation, [type]: value };
    setProjectLocation(newLocation);
    localStorage.setItem('lca_project_location', JSON.stringify(newLocation));
    if (projectInfo.subprojectId) {
      saveProjectConfig(projectInfo.subprojectId, newLocation);
    }
    loadEmissionFactors(
      type === 'country' ? value : projectLocation.country,
      type === 'emirate' ? value : projectLocation.emirate,
      type === 'projectType' ? value : projectLocation.projectType
    );
  };

  const getEmissionFactor = (category: string, type: string, fallback: number): number => {
    if (!emissionFactors) return fallback;
    try {
      switch (category) {
        case 'electricity': return emissionFactors.electricity?.value || fallback;
        case 'transport_road_40t': return emissionFactors.transport?.road_diesel_truck_40t?.value || fallback;
        case 'transport_road_32t': return emissionFactors.transport?.road_diesel_truck_32t?.value || fallback;
        case 'transport_pipeline': return emissionFactors.transport?.pipeline_co2_desert?.value || fallback;
        case 'fuel_natural_gas': return emissionFactors.fuels?.natural_gas?.value || fallback;
        case 'fuel_diesel': return emissionFactors.fuels?.diesel?.value || fallback;
        case 'material_steel': return emissionFactors.materials?.steel?.value || fallback;
        case 'material_cement': return emissionFactors.materials?.cement?.value || fallback;
        case 'desalination': return emissionFactors.desalination?.hybrid?.co2_intensity || fallback;
        case 'cement_calcination': return emissionFactors.cementIndustry?.calcination?.value || fallback;
        default: return fallback;
      }
    } catch (error) {
      return fallback;
    }
  };

  const emissionsByCategory = useMemo(() => {
    const grouped: { [key: string]: EmissionParameter[] } = {};
    availableEmissions.forEach(param => {
      if (!grouped[param.category]) grouped[param.category] = [];
      grouped[param.category].push(param);
    });
    const sortedGrouped: { [key: string]: EmissionParameter[] } = {};
    const categories = Object.keys(grouped);
    categories.filter(cat => cat !== 'eligibility_data').sort().forEach(cat => {
      sortedGrouped[cat] = grouped[cat];
    });
    if (grouped['eligibility_data']) sortedGrouped['eligibility_data'] = grouped['eligibility_data'];
    return sortedGrouped;
  }, [availableEmissions]);

  const getCategoryIcon = (category: string) => {
    const icons: { [key: string]: any } = {
      'energy_emissions': ThunderboltOutlined,
      'project_emissions_data': ExperimentOutlined,
      'leakage_data': AlertOutlined,
      'transport': CarOutlined,
      'infrastructure': ToolOutlined,
      'eligibility_data': CheckCircleOutlined,
    };
    const IconComponent = icons[category] || InfoCircleOutlined;
    return <IconComponent />;
  };

  const getCategoryColor = (category: string) => {
    const colors: { [key: string]: string } = {
      'energy_emissions': '#faad14',
      'project_emissions_data': '#1890ff',
      'leakage_data': '#ff4d4f',
      'transport': '#52c41a',
      'infrastructure': '#722ed1',
      'eligibility_data': '#13c2c2',
    };
    return colors[category] || '#8c8c8c';
  };

  const totalEmissions = useMemo(() => emissionEntries.reduce((sum, entry) => sum + entry.calculatedValue, 0), [emissionEntries]);

  // Count filled template inputs
  const templateInputStats = useMemo(() => {
    if (!lcaTemplate) return { total: 0, filled: 0 };
    let total = 0;
    let filled = 0;
    for (const tmpl of (lcaTemplate.templates || [])) {
      for (const group of (tmpl.groups || [])) {
        for (const comp of (group.components || [])) {
          for (const inp of (comp.inputs || [])) {
            total++;
            const key = `${comp.id}_${inp.inputKey}`;
            if (templateInputValues[key] !== null && templateInputValues[key] !== undefined) {
              filled++;
            }
          }
        }
      }
    }
    return { total, filled };
  }, [lcaTemplate, templateInputValues]);

  const templateTotals = useMemo(() => {
    const empty = { lcaTotalTonnes: 0, bestNetTonnes: 0, removalCount: 0, componentCount: 0, localEstimateTonnes: 0, localEstimateCount: 0 };
    if (!lcaTemplate) return empty;

    const removals = lcaTemplate.removals || [];
    const bestRemoval = selectLatestRemoval(removals);
    const bestNetTonnes = bestRemoval ? (bestRemoval.co2eNetRemovedKg || 0) / 1000 : 0;

    // Isometric-confirmed co2e from existingComponents
    const existComps = normalizeLcaComponents(lcaTemplate.existingComponents || []);
    const apiComps = existComps.filter((c: any) => c.removalTemplateComponentId && c.co2eKg != null);
    const lcaTotalKg = apiComps.reduce((s: number, c: any) => s + (c.co2eKg || 0), 0);

    // Local estimates from user-entered values (template components)
    const apiRtcIds = new Set(apiComps.map((c: any) => c.removalTemplateComponentId));
    let localEstimateKg = 0;
    let localEstimateCount = 0;
    for (const tmpl of (lcaTemplate.templates || [])) {
      for (const group of (tmpl.groups || [])) {
        for (const comp of (group.components || [])) {
          if (apiRtcIds.has(comp.id)) continue;
          // Try backend-computed estimate first (from existingComponents)
          const existing = existComps.find((c: any) => c.removalTemplateComponentId === comp.id);
          if (existing?.localEstimateKg != null) {
            localEstimateKg += existing.localEstimateKg;
            localEstimateCount++;
            continue;
          }
          // Fall back to frontend computation from templateInputValues
          const est = computeComponentEstimateKg(comp, templateInputValues);
          if (est !== null) {
            localEstimateKg += est;
            localEstimateCount++;
          }
        }
      }
    }

    return {
      lcaTotalTonnes: lcaTotalKg / 1000,
      bestNetTonnes,
      removalCount: removals.length,
      componentCount: apiComps.length,
      localEstimateTonnes: localEstimateKg / 1000,
      localEstimateCount,
    };
  }, [lcaTemplate, normalizeLcaComponents, templateInputValues, computeComponentEstimateKg]);

  const columns = [
    {
      title: 'Parameter',
      dataIndex: 'parameter',
      key: 'parameter',
      width: 280,
      render: (text: string, record: EmissionEntry) => (
        <Space direction="vertical" size={4}>
          <div style={{ fontWeight: 800, color: '#1e293b', fontSize: 15, display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ color: getCategoryColor(record.category), fontSize: 18 }}>{getCategoryIcon(record.category)}</span>
            {text}
          </div>
          <Tag color={getCategoryColor(record.category)} bordered={false} style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>{record.category.replace(/_/g, ' ')}</Tag>
        </Space>
      )
    },
    {
      title: 'Activity Type',
      dataIndex: 'activityType',
      key: 'activityType',
      render: (text: string) => <Tag color="orange" bordered={false} style={{ borderRadius: 6, fontWeight: 600 }}>{text.replace(/_/g, ' ').toUpperCase()}</Tag>
    },
    {
      title: 'Calculated Value',
      dataIndex: 'calculatedValue',
      key: 'calculatedValue',
      align: 'right' as 'right',
      render: (value: number, record: EmissionEntry) => (
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: 900, fontSize: 18, color: '#f97316' }}>{value.toFixed(4)}</div>
          <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700 }}>{record.unit}</div>
        </div>
      )
    },
    {
      title: 'Isometric',
      key: 'syncStatus',
      width: 100,
      align: 'center' as 'center',
      render: (_: any, record: EmissionEntry) => {
        const status = syncStatus[record.parameter];
        if (!isIsometricConnected) return <Tag color="default" style={{ fontSize: 10 }}>N/A</Tag>;
        if (status?.datapointId) {
          return (
            <Tooltip title={`Synced — Datapoint: ${status.datapointId}${status.componentId ? `, Component: ${status.componentId}` : ''}`}>
              <Tag color="success" icon={<CheckCircleOutlined />} style={{ fontSize: 11, fontWeight: 600 }}>Synced</Tag>
            </Tooltip>
          );
        }
        return <Tag color="warning" style={{ fontSize: 11, fontWeight: 600 }}>Pending</Tag>;
      }
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 120,
      align: 'center' as 'center',
      render: (_: any, record: EmissionEntry) => (
        <Space size="middle">
          <Tooltip title="Edit">
            <Button type="text" icon={<EditOutlined />} onClick={() => {
              setEditingEntry(record);
              const currentParam = availableEmissions.find(p => p.parameter === record.parameter);
              setCurrentParameter(currentParam || null);
              form.setFieldsValue({ activityType: record.activityType, notes: record.notes, ...record.activityData });
              setIsEditModalVisible(true);
            }} style={{ color: '#1890ff' }} />
          </Tooltip>
          <Tooltip title="Delete">
            <Button type="text" icon={<DeleteOutlined />} onClick={() => { setEntryToDelete(record); setIsDeleteModalVisible(true); }} style={{ color: '#ff4d4f' }} />
          </Tooltip>
        </Space>
      )
    }
  ];

  const tabItems = Object.entries(emissionsByCategory).map(([category, params], index) => ({
    key: index.toString(),
    label: (
      <Space size={8}>
        <span style={{ color: getCategoryColor(category) }}>{getCategoryIcon(category)}</span>
        <span style={{ fontWeight: 700 }}>{category.replace(/_/g, ' ').toUpperCase()}</span>
        <Badge count={params.length} overflowCount={99} style={{ backgroundColor: getCategoryColor(category), fontSize: 10 }} />
      </Space>
    ),
    children: (
      <div className={styles.selectionGrid}>
        {params.map(param => {
          const isSelected = selectedEmissions.includes(param.parameter);
          return (
            <Card
              key={param.parameter}
              className={`${styles.parameterCard} ${isSelected ? styles.selected : ''}`}
              onClick={() => {
                if (selectedEmissions.includes(param.parameter)) {
                  setSelectedEmissions(selectedEmissions.filter(p => p !== param.parameter));
                } else {
                  setSelectedEmissions([...selectedEmissions, param.parameter]);
                }
              }}
              variant="outlined"
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: 12 }}>
                <h4 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: isSelected ? '#f97316' : '#1e293b' }}>{param.parameter}</h4>
                {isSelected && <CheckCircleOutlined style={{ color: '#f97316', fontSize: 18 }} />}
              </div>
              <p style={{ fontSize: 13, color: '#64748b', margin: '0 0 16px 0', lineHeight: 1.5 }}>{param.description}</p>
              <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Tag bordered={false} style={{ fontWeight: 700, borderRadius: 6 }}>{param.unit}</Tag>
                {isSelected && param.category !== 'eligibility_data' && (
                  <Button type="primary" size="small" icon={<PlusOutlined />} onClick={(e) => {
                    e.stopPropagation();
                    setCurrentParameter(param);
                    form.resetFields();
                    setIsModalVisible(true);
                  }} style={{ borderRadius: 8, height: 32, fontWeight: 600 }}>Add Entry</Button>
                )}
                {isSelected && param.category === 'eligibility_data' && <Tag color="cyan" bordered={false} icon={<InfoCircleOutlined />} style={{ fontWeight: 600 }}>Derived</Tag>}
              </div>
            </Card>
          );
        })}
      </div>
    )
  }));

  // Determine if we show the template-driven UI as primary
  const showIsometricTemplate = isIsometricConnected && !!isometricProjectId;

  return (
    <Tabs
      defaultActiveKey="lca"
      type="card"
      size="large"
      style={{ width: "100%" }}
      items={[
        {
          key: "lca",
          label: <span><CalculatorOutlined /> Carbon Accounting</span>,
          children: (
            <div className={styles.lcaContainer}>
              {contextHolder}
              <Card className={`${styles.headerCard} ${styles.glassCard}`} styles={{ body: { padding: 32 } }}>
                <div className={styles.headerContent}>
                  <div className={styles.headerTitle}>
                    <div className={styles.iconWrapper}><CalculatorOutlined style={{ fontSize: 32, color: '#fff' }} /></div>
                    <div>
                      <Title level={2} style={{ margin: 0, fontWeight: 800, letterSpacing: '-0.5px', color: "black", fontSize: "28px" }}>LCA Emission Accounting</Title>
              <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 16, fontWeight: 500 }}>
                {showIsometricTemplate ? 'Template-driven LCA synced with Isometric Certify' : 'Lifecycle emission management & calculations'}
              </p>
            </div>
          </div>
          <div className={styles.projectInfoGrid}>
            <div className={styles.infoItem}><span className={styles.infoLabel}>Registry</span><span className={styles.infoValue}><Tag color="blue" bordered={false} style={{ fontWeight: 700 }}>{selectedRegistry}</Tag></span></div>
            <div className={styles.infoItem}><span className={styles.infoLabel}>Methodology</span><span className={styles.infoValue}><Tag color="green" bordered={false} style={{ fontWeight: 700 }}>{selectedMethodology}</Tag></span></div>
            <div className={styles.infoItem}><span className={styles.infoLabel}>Project</span><span className={styles.infoValue}>{projectInfo.projectName}</span></div>
            {showIsometricTemplate && (
              <div className={styles.infoItem}><span className={styles.infoLabel}>Isometric</span><span className={styles.infoValue}><Tag color="cyan" bordered={false} icon={<LinkOutlined />} style={{ fontWeight: 700 }}>{isometricProjectId.slice(0, 20)}...</Tag></span></div>
            )}
            {!showIsometricTemplate && (
              <div className={styles.infoItem}><span className={styles.infoLabel}>Sub-Project</span><span className={styles.infoValue}>{projectInfo.subprojectName}</span></div>
            )}
          </div>
        </div>
      </Card>

      {/* Summary Banner */}
      <div style={{
        background: 'linear-gradient(135deg, #fff7ed 0%, #fef3c7 100%)',
        borderRadius: 16,
        padding: '20px 28px',
        marginBottom: 24,
        border: '1px solid #fed7aa',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          {showIsometricTemplate ? (
            <>
              <div>
                <Text style={{ fontSize: 12, fontWeight: 700, color: '#92400e', textTransform: 'uppercase' as const, letterSpacing: 0.5 }}>Template Inputs</Text>
                <div style={{ fontSize: 26, fontWeight: 900, color: '#1e293b' }}>
                  {lcaInitStatus?.lcaStatus === 'ready'
                    ? `${templateInputStats.filled} / ${templateInputStats.total}`
                    : 'Template required'}
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#78350f', marginLeft: 6 }}>
                    {lcaInitStatus?.lcaStatus === 'ready' ? 'inputs filled' : ''}
                  </span>
                </div>
                {templateInputStats.total > 0 && (
                  <Progress
                    percent={Math.round((templateInputStats.filled / templateInputStats.total) * 100)}
                    strokeColor={{ from: '#f97316', to: '#fb923c' }}
                    trailColor="rgba(0,0,0,0.08)"
                    style={{ width: 180, marginTop: 4 }}
                    size="small"
                  />
                )}
              </div>
              {templateInputStats.filled > 0 && (templateTotals.componentCount > 0 || templateTotals.localEstimateCount > 0) && (() => {
                const hasIsometric = templateTotals.componentCount > 0;
                const hasLocalEstimate = templateTotals.localEstimateTonnes > 0;
                const displayTonnes = hasIsometric
                  ? templateTotals.lcaTotalTonnes + templateTotals.localEstimateTonnes
                  : templateTotals.localEstimateTonnes;
                const displayCount = templateTotals.componentCount + templateTotals.localEstimateCount;
                return (
                  <div style={{ borderLeft: '2px solid #fed7aa', paddingLeft: 20 }}>
                    <Text style={{ fontSize: 12, fontWeight: 700, color: '#92400e', textTransform: 'uppercase' as const, letterSpacing: 0.5 }}>LCA Emissions</Text>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#dc2626' }}>
                      {displayTonnes > 0
                        ? <>{displayTonnes.toFixed(4)} <span style={{ fontSize: 13, fontWeight: 600, color: '#78350f' }}>tCO2e</span></>
                        : <span style={{ color: '#a16207' }}>No data yet</span>}
                    </div>
                    <Text style={{ fontSize: 11, color: '#92400e' }}>
                      {displayCount} component{displayCount !== 1 ? 's' : ''}
                      {hasLocalEstimate && !hasIsometric && <span style={{ color: '#b45309' }}> (estimated from inputs)</span>}
                      {hasIsometric && templateTotals.localEstimateCount > 0 && <span style={{ color: '#b45309' }}> ({templateTotals.localEstimateCount} estimated from inputs)</span>}
                    </Text>
                  </div>
                );
              })()}
              {templateInputStats.filled > 0 && templateTotals.bestNetTonnes !== 0 && (
                <div style={{ borderLeft: '2px solid #fed7aa', paddingLeft: 20 }}>
                  <Text style={{ fontSize: 12, fontWeight: 700, color: '#92400e', textTransform: 'uppercase' as const, letterSpacing: 0.5 }}>Net Removal</Text>
                  <div style={{ fontSize: 22, fontWeight: 900, color: templateTotals.bestNetTonnes > 0 ? '#16a34a' : '#dc2626' }}>
                    {templateTotals.bestNetTonnes.toFixed(4)} <span style={{ fontSize: 13, fontWeight: 600, color: '#78350f' }}>tCO2</span>
                  </div>
                  <Text style={{ fontSize: 11, color: '#92400e' }}>{templateTotals.removalCount} removal{templateTotals.removalCount !== 1 ? 's' : ''}</Text>
                </div>
              )}
            </>
          ) : (
            <div>
              <Text style={{ fontSize: 12, fontWeight: 700, color: '#92400e', textTransform: 'uppercase' as const, letterSpacing: 0.5 }}>Total Lifecycle Emissions</Text>
              <div style={{ fontSize: 26, fontWeight: 900, color: '#1e293b' }}>
                {totalEmissions.toFixed(4)} <span style={{ fontSize: 14, fontWeight: 600, color: '#78350f' }}>tCO2e</span>
              </div>
              {isIsometricConnected && (() => {
                const syncedCount = emissionEntries.filter(e => syncStatus[e.parameter]?.datapointId).length;
                const totalCount = emissionEntries.length;
                return totalCount > 0 ? (
                  <Tag color={syncedCount === totalCount ? 'success' : 'warning'} icon={<CloudSyncOutlined />} style={{ fontWeight: 600, fontSize: 11, marginTop: 4 }}>
                    {syncedCount}/{totalCount} synced to Isometric
                  </Tag>
                ) : null;
              })()}
            </div>
          )}
        </div>
        <Space size="middle" wrap>
          {showIsometricTemplate && (
            <>
              <Button
                size="large"
                onClick={() => fetchLCATemplate(isometricProjectId)}
                loading={loadingTemplate || isPreparingTemplate}
                style={{ height: 44, borderRadius: 12, fontWeight: 700, minWidth: 160 }}
                icon={<CloudDownloadOutlined />}
              >
                {isPreparingTemplate ? 'Preparing...' : 'Pull from Isometric'}
              </Button>
              <Button
                size="large"
                type="primary"
                onClick={handlePushTemplateInputs}
                loading={isPushingSyncInputs}
                disabled={templateInputStats.filled === 0 || lcaInitStatus?.lcaStatus !== 'ready' || isPreparingTemplate}
                style={{ height: 44, borderRadius: 12, fontWeight: 700, minWidth: 160, background: '#ea580c', borderColor: '#ea580c' }}
                icon={<CloudUploadOutlined />}
              >
                {isPushingSyncInputs ? 'Saving & Syncing...' : 'Save & Push to Isometric'}
              </Button>
            </>
          )}
          {!showIsometricTemplate && (
            <>
              <Button size="large" onClick={async () => {
                setLoading(true);
                syncToDataValidation(emissionEntries);
                try {
                  await saveLCAEntries(emissionEntries);
                  setIsSaved(true);
                  messageApi.success('Saved!');
                } catch {
                  setIsSaved(true);
                  messageApi.warning('LCA data saved to local cache only');
                }
                if (isIsometricConnected && isometricProjectId && emissionEntries.length > 0) {
                  try { await handleSyncToIsometric(); } catch (err) { console.warn('Auto-sync failed:', err); }
                }
                setLoading(false);
              }} loading={loading || isSyncing} style={{ height: 44, borderRadius: 12, fontWeight: 700, minWidth: 140 }} icon={<SaveOutlined />}>Save Progress</Button>
              {isIsometricConnected && isometricProjectId && (
                <Tooltip title={`Sync ${emissionEntries.length} entries to Isometric`}>
                  <Button
                    size="large"
                    type="primary"
                    onClick={handleSyncToIsometric}
                    loading={isSyncing}
                    disabled={emissionEntries.length === 0}
                    style={{ height: 44, borderRadius: 12, fontWeight: 700, minWidth: 160, background: '#ea580c', borderColor: '#ea580c' }}
                    icon={<CloudUploadOutlined />}
                  >
                    {isSyncing ? 'Syncing...' : 'Sync to Isometric'}
                  </Button>
                </Tooltip>
              )}
            </>
          )}
          <Button type="primary" size="large" onClick={() => {
            syncToDataValidation(emissionEntries);
            localStorage.setItem('lcaNavigationTrigger', JSON.stringify({ timestamp: new Date().toISOString(), action: 'proceed_from_lca' }));
            setTimeout(() => { setCurrent(showIsometricTemplate ? 3 : 4); router.push('/process'); }, 100);
          }} style={{ height: 44, borderRadius: 12, fontWeight: 700, minWidth: 140, background: '#ea580c', borderColor: '#ea580c' }} icon={<ArrowRightOutlined />}>{showIsometricTemplate ? 'Continue to Project Emissions' : 'Continue to Data Ingestion'}</Button>
        </Space>
      </div>

      {syncError && (
        <Alert
          message="Isometric Sync Issues"
          description={syncError}
          type="warning"
          closable
          onClose={() => setSyncError('')}
          style={{ marginBottom: 16, borderRadius: 12 }}
        />
      )}

      {/* =========================================================================
          ISOMETRIC TEMPLATE-DRIVEN LCA (primary when connected)
          ========================================================================= */}
      {showIsometricTemplate && (
        <div className={styles.configSection}>
          <div className={styles.sectionTitle}>
            <GlobalOutlined style={{ color: '#3b82f6', fontSize: 24 }} />
            <h2>Isometric Removal Template</h2>
          </div>

          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16, borderRadius: 12 }}
            message="Removal Template Status"
            description={
              lcaTemplate && (lcaTemplate.templates || []).length > 0
                ? `Template ready – ${(lcaTemplate.templates || []).length} group(s), ${(lcaTemplate.templates || []).reduce((acc: number, t: any) => acc + (t.groups || []).reduce((ga: number, g: any) => ga + (g.components?.length || 0), 0), 0)} component(s). Review and finalize your carbon accounting inputs below.`
                : 'No removal template found yet. The template will be prepared automatically when your project is ready. Click "Retry Template Preparation" above to check again.'
            }
          />

          {loadingTemplate && (
            <Card className={styles.glassCard} styles={{ body: { padding: 48, textAlign: 'center' } }}>
              <SyncOutlined spin style={{ fontSize: 32, color: '#3b82f6', marginBottom: 12 }} />
              <div style={{ fontSize: 16, color: '#64748b', fontWeight: 600 }}>Loading LCA template from Isometric...</div>
            </Card>
          )}

          {!lcaTemplate && !loadingTemplate && (
            <Card className={styles.glassCard} styles={{ body: { padding: 32 } }}>
              <Alert
                type="info"
                showIcon
                message="No LCA template loaded"
                description="Click 'Pull from Isometric' to fetch your project's LCA structure. This will load the removal template with component groups and their expected inputs."
                style={{ borderRadius: 10 }}
              />
              <div style={{ textAlign: 'center', marginTop: 20 }}>
                <Button
                  type="primary"
                  size="large"
                  icon={<CloudDownloadOutlined />}
                  onClick={() => fetchLCATemplate(isometricProjectId)}
                  loading={loadingTemplate || isPreparingTemplate}
                  style={{ borderRadius: 16, fontWeight: 700, height: 48, padding: '0 32px' }}
                >
                  Pull LCA Template
                </Button>
              </div>
            </Card>
          )}

          {lcaTemplate && !loadingTemplate && (lcaTemplate.templates || []).length === 0 && (
            <Card className={styles.glassCard} styles={{ body: { padding: 32 } }}>
              <Alert
                type={lcaInitStatus?.lcaStatus === 'unsupported' ? 'warning' : 'info'}
                showIcon
                message={
                  isPreparingTemplate
                    ? 'Preparing Isometric template...'
                    : 'Project LCA template is not initialized in Certify'
                }
                description={
                  isPreparingTemplate
                    ? 'MinRV is attempting to prepare this imported project automatically.'
                    : (lcaInitStatus?.message || 'This imported project is still in the empty "Load template" state on Isometric. MinRV cannot show template-driven inputs until the project has an initialized LCA/template.')
                }
                style={{ borderRadius: 10 }}
              />
              <div style={{ marginTop: 16, fontSize: 13, color: '#64748b' }}>
                Supported destination for monitoring-period data: <strong>Removal Data</strong>.
              </div>
              <div style={{ marginTop: 6, fontSize: 13, color: '#64748b' }}>
                Template initialization may take a moment. Click <strong>Retry Template Preparation</strong> below to try again. MinRV will automatically poll until the template is ready.
              </div>
              <div style={{ textAlign: 'center', marginTop: 20 }}>
                <Button
                  type="primary"
                  size="large"
                  icon={<CloudDownloadOutlined />}
                  onClick={() => fetchLCATemplate(isometricProjectId)}
                  loading={loadingTemplate || isPreparingTemplate}
                  style={{ borderRadius: 16, fontWeight: 700, height: 48, padding: '0 32px' }}
                >
                  Retry Template Preparation
                </Button>
              </div>
            </Card>
          )}

          {lcaTemplate && lcaTemplate.templates?.map((tmpl: any) => (
            <div key={tmpl.id} style={{ marginBottom: 24 }}>
              {/* Template header */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16,
                padding: '12px 20px', borderRadius: 14,
                background: 'linear-gradient(135deg, rgba(59,130,246,0.06) 0%, rgba(59,130,246,0.02) 100%)',
                border: '1px solid rgba(59,130,246,0.15)',
              }}>
                <ClusterOutlined style={{ color: '#3b82f6', fontSize: 20 }} />
                <span style={{ fontWeight: 800, fontSize: 17, color: '#0f172a' }}>Template: {tmpl.name}</span>
                <Tag color="blue" style={{ marginLeft: 'auto', fontWeight: 700 }}>
                  {tmpl.groups?.reduce((acc: number, g: any) => acc + (g.components?.length || 0), 0)} components
                </Tag>
              </div>

              {/* Groups as collapsible panels -- collapsed by default */}
              <Collapse
                defaultActiveKey={[]}
                expandIcon={({ isActive }) => isActive ? <DownOutlined style={{ color: '#f97316' }} /> : <RightOutlined style={{ color: '#94a3b8' }} />}
                style={{ background: 'transparent', border: 'none' }}
                items={tmpl.groups?.map((group: any, gi: number) => {
                  const syncedCount = (group.components || []).filter((c: any) => {
                    const requiredKeys = new Set((c.inputs || []).map((i: any) => i.inputKey));
                    if (requiredKeys.size === 0) return false;

                    // Strict authoritative linkage: only components explicitly linked to this RTC count as synced.
                    const linked = (lcaTemplate.existingComponents || []).filter((ec: any) =>
                      ec?.removalTemplateComponentId && ec.removalTemplateComponentId === c.id
                    );
                    if (linked.length === 0) return false;

                    return linked.some((matched: any) => {
                      const availableKeys = new Set((matched.inputs || []).map((i: any) => i.input_key || i.inputKey));
                      return [...requiredKeys].every((k) => availableKeys.has(k));
                    });
                  }).length;
                  const totalCount = group.components?.length || 0;
                  const allSynced = syncedCount > 0 && syncedCount >= totalCount;

                  return {
                    key: gi.toString(),
                    label: (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
                        <span style={{ fontWeight: 700, fontSize: 15, color: '#1e293b' }}>{group.name}</span>
                        <Badge count={totalCount} style={{ backgroundColor: '#f97316', fontSize: 10 }} />
                        {group.description && (
                          <Text type="secondary" style={{ fontSize: 12, marginLeft: 4, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.description}</Text>
                        )}
                        <span style={{ marginLeft: 'auto', fontWeight: 700, fontSize: 13, color: allSynced ? '#059669' : syncedCount > 0 ? '#d97706' : '#94a3b8', whiteSpace: 'nowrap' }}>
                          {allSynced ? '✓ Synced' : syncedCount > 0 ? `${syncedCount}/${totalCount} synced` : 'Not synced'}
                        </span>
                      </div>
                    ),
                    style: {
                      marginBottom: 12,
                      borderRadius: 16,
                      border: '1px solid #e2e8f0',
                      background: '#fff',
                      overflow: 'hidden',
                    },
                    children: (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                        {group.components?.map((comp: any, ci: number) => {
                          const fixedInputs = (comp.inputs || []).filter((inp: any) => inp.type === 'fixed');
                          const monitoredInputs = (comp.inputs || []).filter((inp: any) => inp.type === 'monitored');
                          const allInputs = comp.inputs || [];

                          const totalInputCount = allInputs.length;
                          const filledCount = allInputs.filter((inp: any) => {
                            const key = `${comp.id}_${inp.inputKey}`;
                            const hasUserVal = templateInputValues[key] !== null && templateInputValues[key] !== undefined;
                            const hasIsoVal = inp.currentValue?.magnitude !== undefined && inp.currentValue?.magnitude !== null;
                            return hasUserVal || hasIsoVal;
                          }).length;
                          const isComplete = totalInputCount > 0 && filledCount === totalInputCount;

                          const renderInputRow = (inp: any, ii: number) => {
                            const inputKey = `${comp.id}_${inp.inputKey}`;
                            const currentVal = templateInputValues[inputKey];
                            const hasExistingValue = inp.currentValue?.magnitude !== undefined && inp.currentValue?.magnitude !== null;
                            const unitLabel = inp.compatibleUnit || inp.unit || inp.quantityKind || '';

                            return (
                              <div key={ii} style={{
                                display: 'grid',
                                gridTemplateColumns: '200px 1fr auto',
                                alignItems: 'center',
                                gap: 12,
                                padding: '12px 16px',
                                borderRadius: 10,
                                background: hasExistingValue
                                  ? 'rgba(16,185,129,0.03)'
                                  : (currentVal !== null && currentVal !== undefined)
                                    ? 'rgba(249,115,22,0.03)'
                                    : '#fafbfc',
                                border: hasExistingValue
                                  ? '1px solid rgba(16,185,129,0.2)'
                                  : (currentVal !== null && currentVal !== undefined)
                                    ? '1px solid rgba(249,115,22,0.2)'
                                    : '1px solid #eef1f5',
                              }}>
                                {/* Label column */}
                                <Tooltip title={`Key: ${inp.inputKey} | Quantity kind: ${inp.quantityKind || 'N/A'}`}>
                                  <div>
                                    <div style={{ fontWeight: 600, fontSize: 13, color: '#1e293b', lineHeight: 1.4 }}>
                                      {inp.displayName}
                                    </div>
                                    {hasExistingValue && (
                                      <div style={{ fontSize: 10, color: '#10b981', fontWeight: 600, marginTop: 2 }}>
                                        <CheckCircleOutlined /> {inp.currentValue.magnitude} {inp.currentValue.unit || ''}
                                      </div>
                                    )}
                                  </div>
                                </Tooltip>

                                {/* Input column */}
                                <InputNumber
                                  value={currentVal ?? undefined}
                                  placeholder={hasExistingValue ? String(inp.currentValue.magnitude) : `Enter value...`}
                                  onChange={(val) => {
                                    setTemplateInputValues(prev => ({ ...prev, [inputKey]: val }));
                                  }}
                                  style={{ width: '100%' }}
                                  size="middle"
                                  precision={6}
                                />

                                {/* Unit column */}
                                {unitLabel && (
                                  <div style={{
                                    fontSize: 11, color: '#94a3b8', fontWeight: 600,
                                    whiteSpace: 'nowrap', padding: '6px 10px',
                                    background: '#f1f5f9', borderRadius: 6,
                                    textAlign: 'center', minWidth: 40,
                                  }}>
                                    {unitLabel}
                                  </div>
                                )}
                              </div>
                            );
                          };

                          return (
                            <Card
                              key={ci}
                              size="small"
                              style={{
                                borderRadius: 14,
                                border: '1px solid #e2e8f0',
                                background: '#fff',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                              }}
                              styles={{ body: { padding: 0 } }}
                            >
                              {/* Component header */}
                              <div style={{
                                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                padding: '14px 20px',
                                borderBottom: '1px solid #f1f5f9',
                                background: '#fafbfc',
                                borderRadius: '14px 14px 0 0',
                              }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <ExperimentOutlined style={{ color: '#3b82f6', fontSize: 16 }} />
                                  <span style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>{comp.displayName}</span>
                                </div>
                                {totalInputCount > 0 && (
                                  isComplete ? (
                                    <Tag color="success" icon={<CheckCircleOutlined />} style={{ borderRadius: 6, fontSize: 11, fontWeight: 600, margin: 0 }}>Complete</Tag>
                                  ) : (
                                    <Tag color="orange" style={{ borderRadius: 6, fontSize: 11, fontWeight: 600, margin: 0 }}>Inputs required</Tag>
                                  )
                                )}
                              </div>

                              <div style={{ padding: '16px 20px' }}>
                                {/* FIXED INPUTS */}
                                {fixedInputs.length > 0 && (
                                  <div style={{ marginBottom: monitoredInputs.length > 0 ? 20 : 0 }}>
                                    <div style={{
                                      fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase',
                                      letterSpacing: '0.8px', marginBottom: 10,
                                    }}>
                                      Fixed Inputs
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                      {fixedInputs.map(renderInputRow)}
                                    </div>
                                  </div>
                                )}

                                {/* MONITORED INPUTS */}
                                {monitoredInputs.length > 0 && (
                                  <div>
                                    <div style={{
                                      fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase',
                                      letterSpacing: '0.8px', marginBottom: 10,
                                    }}>
                                      Monitored Inputs
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                      {monitoredInputs.map(renderInputRow)}
                                    </div>
                                  </div>
                                )}

                                {totalInputCount === 0 && (
                                  <Text type="secondary" style={{ fontSize: 12 }}>No inputs defined for this component</Text>
                                )}

                                {/* Blueprint Details */}
                                {comp.blueprint && (
                                  <div style={{
                                    marginTop: 18, paddingTop: 14,
                                    borderTop: '1px solid #f1f5f9',
                                  }}>
                                    <div style={{
                                      fontSize: 10, fontWeight: 700, color: '#b0b8c4', textTransform: 'uppercase',
                                      letterSpacing: '0.8px', marginBottom: 8,
                                    }}>
                                      Blueprint Details
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 24px', fontSize: 12 }}>
                                      <div>
                                        <span style={{ color: '#94a3b8', fontWeight: 600 }}>Blueprint </span>
                                        <span style={{ color: '#334155', fontWeight: 600 }}>{comp.blueprint.displayName}</span>
                                      </div>
                                      <div>
                                        <span style={{ color: '#94a3b8', fontWeight: 600 }}>Key </span>
                                        <code style={{ color: '#334155', fontSize: 11, background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>{comp.blueprintKey}</code>
                                      </div>
                                      {comp.blueprint.calculationFormula && (
                                        <div>
                                          <span style={{ color: '#94a3b8', fontWeight: 600 }}>Calculation </span>
                                          <code style={{ color: '#334155', fontSize: 11, background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>{comp.blueprint.calculationFormula}</code>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}
                                {!comp.blueprint && (
                                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                                    <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>Blueprint: </span>
                                    <code style={{ fontSize: 11, color: '#334155', background: '#f1f5f9', padding: '1px 6px', borderRadius: 4 }}>{comp.blueprintKey}</code>
                                  </div>
                                )}
                              </div>
                            </Card>
                          );
                        })}
                      </div>
                    ),
                  };
                })}
              />
            </div>
          ))}

          {/* Existing data summary */}
          {lcaTemplate && (lcaTemplate.removals?.length > 0 || lcaTemplate.existingComponents?.length > 0) && (
            <Card className={styles.glassCard} styles={{ body: { padding: '16px 24px' } }} style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <CheckCircleOutlined style={{ color: '#10b981', fontSize: 18 }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#065f46' }}>Existing Data on Isometric</div>
                  <div style={{ fontSize: 12, color: '#047857' }}>
                    {lcaTemplate.removals?.length || 0} removal(s), {lcaTemplate.existingComponents?.length || 0} linked components, {lcaTemplate.existingDatapoints?.length || 0} datapoints
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* =========================================================================
          FALLBACK: MinRV Manual LCA (only shown when Isometric template mode is off)
          ========================================================================= */}
      {!showIsometricTemplate && <ManualLCAContent />}

      {/* Add Emission Modal */}
      <Modal open={isModalVisible} onCancel={() => setIsModalVisible(false)} footer={null} width={720} centered className={styles.customModal} styles={{ body: { padding: 0 } }}>
        <div className={`${styles.modalHeader} ${styles.modalHeaderOrange}`}>
          <div className={styles.modalHeaderContent}><h2 className={styles.modalHeaderTitle}>Add Emission Data</h2><p className={styles.modalHeaderSubtitle}>{currentParameter?.parameter}</p></div>
        </div>
        <div className={styles.modalBody}>{currentParameter && <EmissionFormContent parameter={currentParameter} form={form} emissionFactors={emissionFactors} factorsLoaded={factorsLoaded} />}</div>
        <div className={styles.modalFooter}><Button size="large" onClick={() => setIsModalVisible(false)}>Cancel</Button><Button type="primary" size="large" icon={<CalculatorOutlined />} onClick={handleAddEmission}>Add Entry</Button></div>
      </Modal>

      {/* Edit Emission Modal */}
      <Modal open={isEditModalVisible} onCancel={() => setIsEditModalVisible(false)} footer={null} width={720} centered className={styles.customModal} styles={{ body: { padding: 0 } }}>
        <div className={`${styles.modalHeader} ${styles.modalHeaderBlue}`}>
          <div className={styles.modalHeaderContent}><h2 className={styles.modalHeaderTitle}>Update Entry</h2><p className={styles.modalHeaderSubtitle}>{editingEntry?.parameter}</p></div>
        </div>
        <div className={styles.modalBody}>{currentParameter && <EmissionFormContent parameter={currentParameter} form={form} emissionFactors={emissionFactors} factorsLoaded={factorsLoaded} initialActivityType={editingEntry?.activityType} />}</div>
        <div className={styles.modalFooter}><Button size="large" onClick={() => setIsEditModalVisible(false)}>Cancel</Button><Button type="primary" size="large" icon={<SyncOutlined />} onClick={handleUpdateEmission}>Update Entry</Button></div>
      </Modal>

      {/* Delete Confirmation */}
      <Modal title="Confirm Deletion" open={isDeleteModalVisible} onOk={confirmDelete} onCancel={() => setIsDeleteModalVisible(false)} okText="Delete" okButtonProps={{ danger: true, size: 'large', style: { borderRadius: 12, fontWeight: 600 } }} cancelButtonProps={{ size: 'large', style: { borderRadius: 12, fontWeight: 600 } }} centered className={styles.customModal}>
        <div style={{ padding: '20px 0' }}><p style={{ fontSize: 16, color: '#1e293b', fontWeight: 500 }}>Are you sure you want to remove the entry for <strong style={{ color: '#f97316' }}>{entryToDelete?.parameter}</strong>?</p></div>
      </Modal>
            </div>
          ),
        },
        {
          key: "geochemistry",
          label: <span><ExperimentOutlined /> Geochemistry Lab Results</span>,
          children: <GeochemistryModule />,
        },
      ]}
    />
  );

  // Inner component to render the manual LCA sections (avoids duplicating JSX)
  function ManualLCAContent() {
    return (
      <>
        {/* Project Configuration */}
        <div className={styles.configSection}>
          <div className={styles.sectionTitle}><GlobalOutlined style={{ color: '#f97316', fontSize: 24 }} /><h2>Project Configuration</h2></div>
          <Card className={styles.glassCard} styles={{ body: { padding: 24 } }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
              <div><label style={{ display: 'block', marginBottom: 8, fontWeight: 700, fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Country</label>
                <Select value={projectLocation.country} onChange={(val) => handleLocationChange('country', val)} style={{ width: '100%' }} size="large">
                  {availableCountries.map(c => <Option key={c} value={c}>{c}</Option>)}
                </Select>
              </div>
              <div><label style={{ display: 'block', marginBottom: 8, fontWeight: 700, fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Emirate</label>
                <Select value={projectLocation.emirate} onChange={(val) => handleLocationChange('emirate', val)} style={{ width: '100%' }} size="large">
                  {availableEmirates.map(e => <Option key={e} value={e}>{e.replace(/_/g, ' ')}</Option>)}
                </Select>
              </div>
              <div><label style={{ display: 'block', marginBottom: 8, fontWeight: 700, fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Project Type</label>
                <Select value={projectLocation.projectType} onChange={(val) => handleLocationChange('projectType', val)} style={{ width: '100%' }} size="large">
                  {projectTypes.map(t => <Option key={t.value} value={t.value}>{t.label}</Option>)}
                </Select>
              </div>
            </div>
          </Card>
        </div>

        {/* Emission Parameters */}
        <div className={styles.configSection}>
          <div className={styles.sectionTitle}><ClusterOutlined style={{ color: '#f97316', fontSize: 24 }} /><h2>Emission Parameters</h2></div>
          <Tabs items={tabItems} className={styles.glassCard} style={{ padding: '0 24px 24px' }} />
        </div>

        {/* Quick Manual Entry */}
        <div className={styles.configSection}>
          <div className={styles.sectionTitle}><EditOutlined style={{ color: '#f97316', fontSize: 24 }} /><h2>Quick Manual Entry</h2></div>
          <Card className={styles.glassCard} styles={{ body: { padding: 32 } }}>
            <Form form={manualInputForm} layout="vertical">
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 24, alignItems: 'end' }}>
                <Form.Item name="parameter" label={<span style={{ fontWeight: 700, fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Target Parameter</span>} rules={[{ required: true }]}>
                  <Select size="large" placeholder="Select parameter" showSearch optionFilterProp="children" onChange={setManualSelectedParameter} style={{ background: '#f8fafc', borderRadius: 12 }}>
                    {availableEmissions.map(p => <Option key={p.parameter} value={p.parameter}>{p.parameter} ({p.unit})</Option>)}
                  </Select>
                </Form.Item>
                <Form.Item name="value" label={<span style={{ fontWeight: 700, fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Value (tCO2e)</span>} rules={[{ required: true }]}>
                  <InputNumber size="large" placeholder="0.00" style={{ width: '100%', background: '#f8fafc', borderRadius: 12 }} precision={4} />
                </Form.Item>
                <Form.Item style={{ marginBottom: 24 }}><Button type="primary" size="large" icon={<PlusOutlined />} onClick={handleDirectManualInput} style={{ height: 48, borderRadius: 16, fontWeight: 700, padding: '0 32px' }}>Add Entry</Button></Form.Item>
              </div>
              <Form.Item name="notes" label={<span style={{ fontWeight: 700, fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>Reference / Notes</span>}><TextArea rows={2} placeholder="Optional documentation..." style={{ background: '#f8fafc', borderRadius: 16 }} /></Form.Item>
            </Form>
          </Card>
        </div>

        {/* Detailed Inventory */}
        {emissionEntries.length > 0 && (
          <div className={styles.configSection}>
            <div className={styles.sectionTitle}><DashboardOutlined style={{ color: '#f97316', fontSize: 24 }} /><h2>Detailed Inventory</h2></div>
            <Card className={styles.resultsCard} styles={{ body: { padding: 0 } }}><Table columns={columns} dataSource={emissionEntries} rowKey="id" pagination={{ pageSize: 5 }} /></Card>
          </div>
        )}
      </>
    );
  }
};

const EmissionFormContent: React.FC<{ parameter: EmissionParameter; form: any; emissionFactors: EmissionFactors | null; factorsLoaded: boolean; initialActivityType?: string; }> = ({ parameter, form, emissionFactors, factorsLoaded, initialActivityType }) => {
  const [activityType, setActivityType] = useState<string>(initialActivityType || '');
  useEffect(() => { if (initialActivityType) setActivityType(initialActivityType); }, [initialActivityType]);

  const renderActivityFields = () => {
    if (!parameter || !parameter.activity_types || !activityType) return null;
    const selectedActivity = parameter.activity_types.find((act: ActivityType) => act.name === activityType);
    if (!selectedActivity) return null;
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
        {selectedActivity.input_fields.map((field: InputField) => {
          let initialValue = field.default_value;
          if (field.emission_factor_key && factorsLoaded) {
            const keys = field.emission_factor_key.split('.');
            let factorValue: any = emissionFactors;
            for (const key of keys) if (factorValue && factorValue[key]) factorValue = factorValue[key];
            if (factorValue && typeof factorValue === 'object' && factorValue.value !== undefined) initialValue = factorValue.value;
            else if (typeof factorValue === 'number') initialValue = factorValue;
          }
          return (
            <Form.Item key={field.name} name={field.name} label={<span className={styles.formLabel}>{field.label} {field.unit && `(${field.unit})`}</span>} rules={[{ required: field.required !== false }]} initialValue={initialValue}>
              <InputNumber style={{ width: '100%' }} size="large" />
            </Form.Item>
          );
        })}
      </div>
    );
  };

  return (
    <Form form={form} layout="vertical">
      <Form.Item name="activityType" label={<span className={styles.formLabel}>Select Activity Pattern</span>} rules={[{ required: true }]}>
        <Select placeholder="Choose calculation pattern..." onChange={setActivityType} size="large">
          {parameter.activity_types?.map(act => <Option key={act.name} value={act.name}>{act.description || act.name.replace(/_/g, ' ')}</Option>)}
        </Select>
      </Form.Item>
      {activityType && renderActivityFields()}
      <Form.Item name="notes" label={<span className={styles.formLabel}>Context Notes</span>}><TextArea rows={3} placeholder="Optional evidence reference..." /></Form.Item>
    </Form>
  );
};

export default LCACalculation;
