'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Card, Button, Modal, message, InputNumber, Tag, Tooltip, Space,
  Typography, Alert, Badge, Collapse, Input, Empty, Spin, Popconfirm,
} from 'antd';
import {
  PlusOutlined, DeleteOutlined, SyncOutlined, SearchOutlined,
  CheckCircleOutlined, InfoCircleOutlined, CloudSyncOutlined,
  CloudDownloadOutlined, ExperimentOutlined, ThunderboltOutlined,
  ReloadOutlined, ArrowRightOutlined, SaveOutlined,
} from '@ant-design/icons';
import { useRouter } from 'next/navigation';
import { useAppContext } from '@/context/AppContext';
import {
  getProjectEmissionBlueprints,
  getExistingProjectEmissions,
  addProjectEmissionComponent,
  deleteProjectEmissionComponent,
  EmissionBlueprint,
  BlueprintInput,
  ExistingEmissionComponent,
} from '@/app/services/api/isometricAPI';

const { Title, Text } = Typography;
const { Panel } = Collapse;

export default function ProjectEmissions() {
  const [messageApi, contextHolder] = message.useMessage();
  const router = useRouter();
  const { setCurrent } = useAppContext();

  const [isIsometricConnected, setIsIsometricConnected] = useState(false);
  const [isometricProjectId, setIsometricProjectId] = useState('');
  const [projectName, setProjectName] = useState('');

  const [blueprints, setBlueprints] = useState<EmissionBlueprint[]>([]);
  const [loadingBlueprints, setLoadingBlueprints] = useState(false);

  const [existingComponents, setExistingComponents] = useState<ExistingEmissionComponent[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(false);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [selectedBlueprint, setSelectedBlueprint] = useState<EmissionBlueprint | null>(null);
  const [blueprintSearch, setBlueprintSearch] = useState('');
  const [addInputValues, setAddInputValues] = useState<Record<string, number | null>>({});
  const [isAdding, setIsAdding] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const syncProjectEmissionsToDataValidation = useCallback((components: ExistingEmissionComponent[]) => {
    try {
      const BLUEPRINT_FORMULAS: Record<string, (v: Record<string, number>) => number> = {
        electricity_ratio_based_emissions: (v) => v.carbon_intensity * v.energy * v.mass_feedstock,
        grid_electricity_use: (v) => v.electricity_use * v.grid_carbon_intensity,
        specific_volume_based_emissions: (v) => v.emissions_factor * v.volume_material_per_mass * v.feedstock_mass * 1000,
        transport: (v) => v.carbon_intensity * v.distance * v.mass / 1_000_000,
        fuel_usage_by_volume: (v) => v.fuel_combustion_carbon_intensity * v.volume_of_fuel,
        off_platform_sequestration: (v) => v.off_platform_sequestration,
        mass_based_ci_emissions: (v) => v.carbon_intensity * v.mass,
        distance_based_ci_emissions: (v) => v.carbon_intensity * v.distance,
      };
      const timestamp = new Date().toISOString();
      const peRows = components
        .map(c => {
          let feEstKg: number | null = null;
          if (c.co2eKg == null && c.blueprintKey && BLUEPRINT_FORMULAS[c.blueprintKey]) {
            const formula = BLUEPRINT_FORMULAS[c.blueprintKey];
            const vals: Record<string, number> = {};
            let complete = true;
            for (const inp of (c.inputs || [])) {
              const key = (inp as any).inputKey || (inp as any).input_key;
              const mag = (inp as any).currentValue?.magnitude ?? null;
              if (mag == null || isNaN(Number(mag))) { complete = false; break; }
              vals[key] = Number(mag);
            }
            if (complete) {
              try { const r = formula(vals); if (Number.isFinite(r)) feEstKg = r; } catch { /* ignore */ }
            }
          }
          // Generic fallback: multiply all input magnitudes for unknown blueprints
          if (feEstKg == null && c.co2eKg == null) {
            const mags = (c.inputs || [])
              .map((inp: any) => inp.currentValue?.magnitude)
              .filter((m: any): m is number => m != null && !isNaN(Number(m)))
              .map(Number);
            if (mags.length > 0 && mags.length === (c.inputs || []).length) {
              const product = mags.reduce((a: number, b: number) => a * b, 1);
              if (Number.isFinite(product)) feEstKg = product;
            }
          }
          const effectiveKg = c.co2eKg ?? (c as any).localEstimateKg ?? feEstKg;
          const isApi = c.co2eKg != null;
          const isEstimate = !isApi && effectiveKg != null;
          const valueTonnes = effectiveKg != null ? effectiveKg / 1000 : 0;

          return {
            PARAMETER: c.displayName.replace(/^PE:\s*/, ''),
            VALUE: valueTonnes,
            UNIT: 'tCO2e',
            DATA_CATEGORY: 'Project Emissions',
            SOURCE: 'PROJECT_EMISSIONS',
            confidence: isApi ? 1.0 : isEstimate ? 0.8 : 0.5,
            calculationMethod: isApi ? 'Isometric Project Emissions' : isEstimate ? 'Local estimate from inputs' : 'Pending Isometric calculation',
            TIMESTAMP: timestamp,
            METADATA: JSON.stringify({
              blueprintKey: c.blueprintKey,
              componentId: c.id,
              co2eKg: c.co2eKg,
              localEstimateKg: effectiveKg,
              valueSource: isApi ? 'isometric_api' : isEstimate ? 'local_estimate' : 'pending_isometric',
              displayUnitHint: Math.abs(valueTonnes) < 0.001 && valueTonnes !== 0 ? 'kgCO2e' : 'tCO2e',
            }),
          };
        });

      const existing = localStorage.getItem('liveIntelligentParams');
      let current: any = { rows: [], updatedAt: timestamp };
      if (existing) { try { current = JSON.parse(existing); } catch { /* keep default */ } }

      const nonPERows = (current.rows || []).filter(
        (r: any) => (r.SOURCE || r.source || '').toUpperCase() !== 'PROJECT_EMISSIONS'
      );

      current.rows = [...nonPERows, ...peRows];
      current.updatedAt = timestamp;
      localStorage.setItem('liveIntelligentParams', JSON.stringify(current));
      window.dispatchEvent(new CustomEvent('lcaDataUpdated', {
        detail: { lcaParams: peRows.length, timestamp, action: 'project_emissions_sync' },
      }));

      // Persist full component data so DQR can read it for ANY blueprint type
      const pid = localStorage.getItem('isometricProjectId') || '';
      if (pid) {
        localStorage.setItem(
          `peComponents:${pid}`,
          JSON.stringify({ components, updatedAt: timestamp }),
        );
      }
    } catch (err) {
      console.error('Error syncing project emissions to data validation:', err);
    }
  }, []);

  const loadIsometricInfo = useCallback(() => {
    const connected = localStorage.getItem('isometricConnected') === 'true';
    const pid = localStorage.getItem('isometricProjectId') || '';
    const pname = localStorage.getItem('isometricProjectName') || '';
    setIsIsometricConnected(connected);
    setIsometricProjectId(pid);
    setProjectName(pname);
  }, []);

  useEffect(() => {
    loadIsometricInfo();
    const handler = () => loadIsometricInfo();
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, [loadIsometricInfo]);

  const fetchBlueprints = useCallback(async () => {
    setLoadingBlueprints(true);
    try {
      const res = await getProjectEmissionBlueprints();
      setBlueprints(res.data || []);
    } catch (err: any) {
      messageApi.error(`Failed to load blueprints: ${err.message}`);
    } finally {
      setLoadingBlueprints(false);
    }
  }, [messageApi]);

  const fetchExisting = useCallback(async (pid?: string) => {
    const id = pid || isometricProjectId;
    if (!id) return;
    setLoadingExisting(true);
    try {
      const res = await getExistingProjectEmissions(id);
      const comps = res.data?.components || [];
      setExistingComponents(comps);
      syncProjectEmissionsToDataValidation(comps);
    } catch (err: any) {
      messageApi.error(`Failed to load project emissions: ${err.message}`);
    } finally {
      setLoadingExisting(false);
    }
  }, [isometricProjectId, messageApi, syncProjectEmissionsToDataValidation]);

  useEffect(() => {
    if (isIsometricConnected && isometricProjectId) {
      fetchBlueprints();
      fetchExisting();
    }
  }, [isIsometricConnected, isometricProjectId, fetchBlueprints, fetchExisting]);

  const filteredBlueprints = useMemo(() => {
    if (!blueprintSearch.trim()) return blueprints;
    const q = blueprintSearch.toLowerCase();
    return blueprints.filter(
      b =>
        b.displayName.toLowerCase().includes(q) ||
        b.key.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.tags.some(t => t.toLowerCase().includes(q))
    );
  }, [blueprints, blueprintSearch]);

  const existingBlueprintKeys = useMemo(
    () => new Set(existingComponents.map(c => c.blueprintKey)),
    [existingComponents]
  );

  const handleSelectBlueprint = (bp: EmissionBlueprint) => {
    setSelectedBlueprint(bp);
    const init: Record<string, number | null> = {};
    bp.inputs.forEach(inp => { init[inp.inputKey] = null; });
    setAddInputValues(init);
  };

  const handleAddComponent = async () => {
    if (!selectedBlueprint || !isometricProjectId) return;

    const missing = selectedBlueprint.inputs.filter(inp => addInputValues[inp.inputKey] == null);
    if (missing.length > 0) {
      Modal.warning({
        title: 'Missing Inputs',
        content: (
          <div>
            <p>The following inputs are required:</p>
            <ul>{missing.map(m => <li key={m.inputKey}>{m.displayName}</li>)}</ul>
          </div>
        ),
      });
      return;
    }

    setIsAdding(true);
    try {
      const inputs = selectedBlueprint.inputs.map(inp => ({
        inputKey: inp.inputKey,
        displayName: inp.displayName,
        value: addInputValues[inp.inputKey]!,
        compatibleUnit: inp.compatibleUnit || undefined,
      }));

      const res = await addProjectEmissionComponent({
        isometricProjectId,
        blueprintKey: selectedBlueprint.key,
        inputs,
      });

      if (res.success) {
        messageApi.success(`Added "${selectedBlueprint.displayName}" emission component`);
        setAddModalOpen(false);
        setSelectedBlueprint(null);
        setAddInputValues({});
        await fetchExisting();
      } else {
        const errMsg = res.errors?.map((e: any) => `${e.inputKey || e.step}: ${e.error}`).join('\n') || 'Unknown error';
        Modal.error({ title: 'Failed to add component', content: errMsg });
      }
    } catch (err: any) {
      messageApi.error(`Add failed: ${err.message}`);
    } finally {
      setIsAdding(false);
    }
  };

  const handleDeleteComponent = async (componentId: string) => {
    setDeletingId(componentId);
    try {
      const res = await deleteProjectEmissionComponent(componentId);
      if (res.success) {
        messageApi.success('Component removed');
        setExistingComponents(prev => {
          const updated = prev.filter(c => c.id !== componentId);
          syncProjectEmissionsToDataValidation(updated);
          return updated;
        });
      } else {
        messageApi.error('Failed to delete component');
      }
    } catch (err: any) {
      messageApi.error(`Delete failed: ${err.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  if (!isIsometricConnected || !isometricProjectId) {
    return (
      <Card style={{ maxWidth: 700, margin: '40px auto', textAlign: 'center' }}>
        {contextHolder}
        <Alert
          type="info"
          showIcon
          message="Project Not Connected"
          description="Connect to a registry and import a project to configure Project Emissions."
          style={{ marginBottom: 16 }}
        />
        <Button type="primary" onClick={() => setCurrent(0)} style={{ borderRadius: 12, fontWeight: 700, background: '#ea580c', borderColor: '#ea580c' }}>
          Go to Registry Selection
        </Button>
      </Card>
    );
  }

  const summaryBanner = (
    <div style={{
      background: 'linear-gradient(135deg, #fff7ed 0%, #fef3c7 100%)',
      borderRadius: 12,
      padding: '16px 24px',
      marginBottom: 20,
      border: '1px solid #fed7aa',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 12,
    }}>
      <div>
        <Text strong style={{ fontSize: 15, color: '#92400e' }}>
          <ThunderboltOutlined style={{ marginRight: 6 }} />
          Project Emissions
        </Text>
        <Text style={{ marginLeft: 12, color: '#78350f' }}>
          {projectName && <Tag color="orange">{projectName}</Tag>}
          {existingComponents.length} component{existingComponents.length !== 1 ? 's' : ''} configured
        </Text>
      </div>
      <Space>
        <Button
          icon={<CloudDownloadOutlined />}
          onClick={() => fetchExisting()}
          loading={loadingExisting}
        >
          Pull from Isometric
        </Button>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => { setAddModalOpen(true); setBlueprintSearch(''); setSelectedBlueprint(null); }}
          style={{ background: '#ea580c', borderColor: '#ea580c' }}
        >
          Add Emission Component
        </Button>
      </Space>
    </div>
  );

  const renderExistingComponent = (comp: ExistingEmissionComponent) => {
    const co2eDisplay = comp.co2eKg != null
      ? `${(comp.co2eKg / 1000).toFixed(4)} tCO₂e`
      : 'Pending calculation';

    return (
      <Card
        key={comp.id}
        size="small"
        style={{ marginBottom: 12, borderRadius: 10, border: '1px solid #e5e7eb' }}
        title={
          <Space>
            <ExperimentOutlined style={{ color: '#ea580c' }} />
            <Text strong>{comp.displayName}</Text>
            {comp.co2eKg != null && (
              <Tag color={comp.co2eKg > 0 ? 'red' : 'green'}>{co2eDisplay}</Tag>
            )}
          </Space>
        }
        extra={
          <Space>
            <Tag color="blue">{comp.blueprintKey}</Tag>
            <Tooltip title="Synced with Isometric">
              <CheckCircleOutlined style={{ color: '#16a34a', fontSize: 16 }} />
            </Tooltip>
            <Popconfirm
              title="Delete this emission component?"
              description="This will remove it from Isometric as well."
              onConfirm={() => handleDeleteComponent(comp.id)}
              okText="Delete"
              okButtonProps={{ danger: true }}
            >
              <Button
                danger
                size="small"
                icon={<DeleteOutlined />}
                loading={deletingId === comp.id}
              />
            </Popconfirm>
          </Space>
        }
      >
        {comp.inputs.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
            {comp.inputs.map(inp => (
              <div
                key={inp.inputKey}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '6px 10px',
                  background: '#f9fafb',
                  borderRadius: 6,
                  fontSize: 13,
                }}
              >
                <Text style={{ color: '#374151' }}>{inp.inputKey.replace(/_/g, ' ')}</Text>
                <Text strong style={{ color: '#1e40af' }}>
                  {inp.currentValue
                    ? `${inp.currentValue.magnitude} ${inp.currentValue.unit}`
                    : '—'
                  }
                </Text>
              </div>
            ))}
          </div>
        ) : (
          <Text type="secondary">No input data available</Text>
        )}
        {comp.activityStartedAt && (
          <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
            Period: {comp.activityStartedAt.split('T')[0]} → {comp.activityCompletedAt?.split('T')[0] || '—'}
          </Text>
        )}
      </Card>
    );
  };

  const renderBlueprintListItem = (bp: EmissionBlueprint) => {
    const alreadyAdded = existingBlueprintKeys.has(bp.key);
    const isSelected = selectedBlueprint?.key === bp.key;

    return (
      <div
        key={bp.key}
        onClick={() => handleSelectBlueprint(bp)}
        style={{
          padding: '10px 14px',
          cursor: 'pointer',
          borderRadius: 8,
          marginBottom: 4,
          background: isSelected ? '#fff7ed' : 'transparent',
          border: isSelected ? '1px solid #fb923c' : '1px solid transparent',
          transition: 'all 0.15s ease',
        }}
        onMouseEnter={e => { if (!isSelected) (e.currentTarget.style.background = '#f5f5f5'); }}
        onMouseLeave={e => { if (!isSelected) (e.currentTarget.style.background = 'transparent'); }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text strong style={{ fontSize: 13 }}>{bp.displayName}</Text>
          {alreadyAdded && <Tag color="green" style={{ fontSize: 11 }}>Added</Tag>}
        </div>
        <Text type="secondary" style={{ fontSize: 11 }}>{bp.key}</Text>
        {bp.tags.length > 0 && (
          <div style={{ marginTop: 4 }}>
            {bp.tags.slice(0, 3).map(t => (
              <Tag key={t} style={{ fontSize: 10 }}>{t}</Tag>
            ))}
          </div>
        )}
      </div>
    );
  };

  const addComponentModal = (
    <Modal
      title={
        <Space>
          <PlusOutlined style={{ color: '#ea580c' }} />
          <span>Add Emission Component</span>
        </Space>
      }
      open={addModalOpen}
      onCancel={() => { setAddModalOpen(false); setSelectedBlueprint(null); }}
      width={900}
      footer={null}
      destroyOnClose
    >
      <div style={{ display: 'flex', gap: 16, minHeight: 450 }}>
        {/* Left panel: blueprint browser */}
        <div style={{ width: 320, borderRight: '1px solid #e5e7eb', paddingRight: 16, overflow: 'auto', maxHeight: 500 }}>
          <Input
            prefix={<SearchOutlined />}
            placeholder="Search blueprints..."
            value={blueprintSearch}
            onChange={e => setBlueprintSearch(e.target.value)}
            style={{ marginBottom: 10 }}
            allowClear
          />
          {loadingBlueprints ? (
            <div style={{ textAlign: 'center', padding: 40 }}><Spin /></div>
          ) : filteredBlueprints.length === 0 ? (
            <Empty description="No blueprints found" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : (
            filteredBlueprints.map(renderBlueprintListItem)
          )}
        </div>

        {/* Right panel: blueprint details + input form */}
        <div style={{ flex: 1, overflow: 'auto', maxHeight: 500 }}>
          {!selectedBlueprint ? (
            <div style={{ textAlign: 'center', paddingTop: 80, color: '#9ca3af' }}>
              <ExperimentOutlined style={{ fontSize: 36, marginBottom: 12 }} />
              <p>Select a blueprint from the list</p>
            </div>
          ) : (
            <div>
              <Title level={5} style={{ marginTop: 0 }}>{selectedBlueprint.displayName}</Title>
              <Tag color="blue">{selectedBlueprint.key}</Tag>
              {selectedBlueprint.description && (
                <Text type="secondary" style={{ display: 'block', margin: '8px 0' }}>
                  {selectedBlueprint.description}
                </Text>
              )}
              {selectedBlueprint.calculationFormula && (
                <Alert
                  type="info"
                  showIcon
                  icon={<InfoCircleOutlined />}
                  message="Calculation Formula"
                  description={<code style={{ fontSize: 12 }}>{selectedBlueprint.calculationFormula}</code>}
                  style={{ marginBottom: 16, marginTop: 8 }}
                />
              )}

              <Text strong style={{ display: 'block', marginBottom: 8 }}>
                Inputs ({selectedBlueprint.inputs.length})
              </Text>

              {selectedBlueprint.inputs.map(inp => (
                <div
                  key={inp.inputKey}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 140px auto',
                    alignItems: 'center',
                    gap: 10,
                    marginBottom: 8,
                    padding: '8px 10px',
                    background: '#f9fafb',
                    borderRadius: 6,
                  }}
                >
                  <div>
                    <Text style={{ fontSize: 13 }}>{inp.displayName}</Text>
                    {inp.quantityKind && (
                      <Text type="secondary" style={{ fontSize: 11, display: 'block' }}>
                        {inp.quantityKind}
                      </Text>
                    )}
                  </div>
                  <InputNumber
                    size="small"
                    placeholder="Value"
                    style={{ width: '100%' }}
                    value={addInputValues[inp.inputKey]}
                    onChange={val => setAddInputValues(prev => ({ ...prev, [inp.inputKey]: val }))}
                  />
                  <Text type="secondary" style={{ fontSize: 12, minWidth: 40 }}>
                    {inp.compatibleUnit || '—'}
                  </Text>
                </div>
              ))}

              <Button
                type="primary"
                icon={<CloudSyncOutlined />}
                onClick={handleAddComponent}
                loading={isAdding}
                block
                style={{ marginTop: 16, background: '#ea580c', borderColor: '#ea580c' }}
              >
                Add to Isometric
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );

  return (
    <div style={{ padding: '0 8px', maxWidth: 1100, margin: '0 auto' }}>
      {contextHolder}
      {summaryBanner}

      {loadingExisting ? (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Spin size="large" />
          <div style={{ marginTop: 12, color: '#6b7280' }}>Loading project emissions...</div>
        </div>
      ) : existingComponents.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '40px 20px', borderRadius: 12 }}>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <span>
                No project emission components yet.<br />
                <Text type="secondary">Click "Add Emission Component" to get started, or pull existing from Isometric.</Text>
              </span>
            }
          />
        </Card>
      ) : (
        <div>
          {existingComponents.map(renderExistingComponent)}
        </div>
      )}

      {addComponentModal}

      <div style={{
        marginTop: 32,
        padding: '16px 0',
        borderTop: '1px solid #e5e7eb',
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        gap: 12,
      }}>
        <Button
          type="primary"
          size="large"
          icon={<ArrowRightOutlined />}
          onClick={() => {
            syncProjectEmissionsToDataValidation(existingComponents);
            messageApi.success('Project Emissions saved');
            const isIso = localStorage.getItem('selectedRegistry')?.toLowerCase() === 'isometric';
            const nextStep = isIso ? 4 : 5;
            setTimeout(() => { setCurrent(nextStep); router.push('/process'); }, 150);
          }}
          style={{
            height: 44,
            borderRadius: 12,
            fontWeight: 700,
            minWidth: 180,
            background: '#ea580c',
            borderColor: '#ea580c',
          }}
        >
          Save &amp; Continue to Data Ingestion
        </Button>
      </div>
    </div>
  );
}
