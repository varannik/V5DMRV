"use client";

import React, { useState, useEffect } from 'react';
import { 
  Table, Button, Modal, Form, Input, InputNumber, Select, 
  DatePicker, message, Tag, Progress, Tooltip, Space,
  Row, Col, Typography, Empty, Spin, Popconfirm
} from 'antd';
import {
  PlusOutlined, DeleteOutlined, CheckCircleOutlined, EditOutlined,
  WarningOutlined, CloseCircleOutlined, FileTextOutlined,
  ExperimentOutlined, SafetyCertificateOutlined, ThunderboltOutlined,
  AlertOutlined, AuditOutlined, LineChartOutlined, ReloadOutlined,
  CloudServerOutlined, BranchesOutlined, RightOutlined,
  CheckOutlined, ExclamationCircleOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import stylesModule from './ComplianceStep.module.css';
import {
  getReversalEvents, createReversalEvent, deleteReversalEvent, updateReversalEvent,
  getStoragePermits, createStoragePermit, updateStoragePermit, deleteStoragePermit,
  getBiomassSustainability, createBiomassSustainability, deleteBiomassSustainability,
  getRadiocarbonAnalysis, createRadiocarbonAnalysis, deleteRadiocarbonAnalysis,
  getUncertaintyAssessments, createUncertaintyAssessment, deleteUncertaintyAssessment, runMonteCarloSimulation,
  getComplianceDashboard,
  ReversalEvent, StoragePermit, BiomassSustainability, RadiocarbonAnalysis,
  UncertaintyAssessment, EmbodiedEmission,
  createEmbodiedEmission,
  getEmbodiedEmissions,
  deleteEmbodiedEmission
} from '@/app/services/api/complianceAPI';
import { useAppContext } from '@/context/AppContext';
import {
  getIsometricCertifyProjects,
  getIsometricMonitoringRequirements,
  getIsometricGhgStatements,
  getIsometricComponentBlueprints,
} from '@/app/services/api/isometricAPI';

const { Title, Text } = Typography;
const { TextArea } = Input;

// ============================================================================
// STYLES - Ultra Modern Theme
// ============================================================================
const styles = {
  pageContainer: {
    padding: '8px 0',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '32px',
  },
  headerTitle: {
    margin: 0,
    fontSize: '28px',
    fontWeight: 800,
    color: 'black',
    letterSpacing: '-0.5px',
  },
  headerSubtitle: {
    color: '#64748b',
    fontSize: '14px',
    marginTop: '4px',
  },
  tabsContainer: {
    display: 'flex',
    gap: '8px',
    marginBottom: '24px',
    flexWrap: 'wrap' as const,
  },
  tab: (isActive: boolean) => ({
    padding: '12px 22px',
    borderRadius: '14px',
    border: 'none',
    background: isActive 
      ? 'linear-gradient(145deg, #FF7A1A 0%, #FF9A4D 50%, #FFAB60 100%)' 
      : 'linear-gradient(145deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 252, 250, 0.9) 100%)',
    color: isActive ? '#fff' : '#64748b',
    fontWeight: 600,
    fontSize: '13px',
    cursor: 'pointer',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    boxShadow: isActive 
      ? `0 6px 20px rgba(255, 122, 26, 0.35), 
         0 2px 6px rgba(255, 122, 26, 0.2),
         inset 0 1px 0 rgba(255, 255, 255, 0.3)` 
      : `0 2px 8px rgba(0, 0, 0, 0.04),
         inset 0 1px 0 rgba(255, 255, 255, 0.9)`,
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    backdropFilter: 'blur(12px)',
    textShadow: isActive ? '0 1px 2px rgba(0, 0, 0, 0.1)' : 'none',
  }),
  contentCard: {
    background: 'linear-gradient(145deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 252, 250, 0.9) 100%)',
    backdropFilter: 'blur(20px)',
    borderRadius: '24px',
    padding: '32px',
    boxShadow: `
      0 4px 24px rgba(0, 0, 0, 0.04),
      0 1px 2px rgba(0, 0, 0, 0.02),
      inset 0 1px 0 rgba(255, 255, 255, 0.8),
      inset 0 -1px 0 rgba(255, 122, 26, 0.05)
    `,
    border: '1px solid rgba(255, 255, 255, 0.6)',
    position: 'relative' as const,
    overflow: 'hidden',
  },
  statCard: {
    background: 'linear-gradient(145deg, rgba(255, 255, 255, 0.98) 0%, rgba(255, 252, 250, 0.95) 100%)',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid rgba(255, 255, 255, 0.8)',
    boxShadow: `
      0 4px 16px rgba(0, 0, 0, 0.03),
      0 1px 3px rgba(0, 0, 0, 0.02),
      inset 0 1px 0 rgba(255, 255, 255, 1),
      inset 0 -1px 0 rgba(255, 122, 26, 0.03)
    `,
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    position: 'relative' as const,
    overflow: 'hidden',
  },
  statValue: {
    fontSize: '32px',
    fontWeight: 700,
    background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9A4D 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    lineHeight: 1.2,
  },
  statLabel: {
    fontSize: '13px',
    color: '#64748b',
    fontWeight: 500,
    marginTop: '4px',
  },
  alertBanner: (type: 'info' | 'warning' | 'success') => ({
    background: type === 'info' 
      ? 'linear-gradient(145deg, rgba(224, 242, 254, 0.9) 0%, rgba(186, 230, 253, 0.85) 100%)'
      : type === 'warning' 
      ? 'linear-gradient(145deg, rgba(254, 243, 199, 0.9) 0%, rgba(253, 230, 138, 0.85) 100%)'
      : 'linear-gradient(145deg, rgba(209, 250, 229, 0.9) 0%, rgba(167, 243, 208, 0.85) 100%)',
    borderRadius: '14px',
    padding: '16px 22px',
    marginBottom: '20px',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    border: `1px solid ${type === 'info' ? 'rgba(125, 211, 252, 0.5)' : type === 'warning' ? 'rgba(252, 211, 77, 0.5)' : 'rgba(110, 231, 183, 0.5)'}`,
    boxShadow: `
      0 2px 8px ${type === 'info' ? 'rgba(14, 165, 233, 0.08)' : type === 'warning' ? 'rgba(245, 158, 11, 0.08)' : 'rgba(16, 185, 129, 0.08)'},
      inset 0 1px 0 rgba(255, 255, 255, 0.6)
    `,
    backdropFilter: 'blur(8px)',
  }),
  primaryButton: {
    background: 'linear-gradient(145deg, #FF7A1A 0%, #FF9A4D 50%, #FFAB60 100%)',
    border: 'none',
    borderRadius: '12px',
    padding: '12px 28px',
    height: 'auto',
    fontWeight: 600,
    boxShadow: `
      0 6px 20px rgba(255, 122, 26, 0.3),
      0 2px 6px rgba(255, 122, 26, 0.15),
      inset 0 1px 0 rgba(255, 255, 255, 0.25),
      inset 0 -1px 0 rgba(0, 0, 0, 0.1)
    `,
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.1)',
  },
  tableContainer: {
    borderRadius: '16px',
    overflow: 'hidden',
    border: '1px solid rgba(255, 255, 255, 0.6)',
    background: 'linear-gradient(145deg, rgba(255, 255, 255, 0.98) 0%, rgba(255, 252, 250, 0.95) 100%)',
    boxShadow: `
      0 4px 16px rgba(0, 0, 0, 0.03),
      inset 0 1px 0 rgba(255, 255, 255, 0.9)
    `,
  },
  progressRing: (percentage: number) => ({
    width: '130px',
    height: '130px',
    borderRadius: '50%',
    background: `conic-gradient(
      #FF7A1A 0deg ${percentage * 3.6}deg, 
      rgba(241, 245, 249, 0.6) ${percentage * 3.6}deg 360deg
    )`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative' as const,
    boxShadow: `
      0 8px 32px rgba(255, 122, 26, 0.15),
      inset 0 2px 4px rgba(255, 255, 255, 0.3)
    `,
  }),
  progressInner: {
    width: '102px',
    height: '102px',
    borderRadius: '50%',
    background: 'linear-gradient(145deg, rgba(255, 255, 255, 1) 0%, rgba(255, 252, 250, 0.98) 100%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'column' as const,
    boxShadow: 'inset 0 2px 8px rgba(0, 0, 0, 0.04)',
  },
  checklistItem: (status: string) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    padding: '16px 20px',
    borderRadius: '14px',
    background: status === 'compliant' 
      ? 'linear-gradient(145deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.04) 100%)' 
      : status === 'missing' 
      ? 'linear-gradient(145deg, rgba(239, 68, 68, 0.08) 0%, rgba(239, 68, 68, 0.04) 100%)' 
      : 'linear-gradient(145deg, rgba(148, 163, 184, 0.08) 0%, rgba(148, 163, 184, 0.04) 100%)',
    marginBottom: '10px',
    border: `1px solid ${status === 'compliant' ? 'rgba(16, 185, 129, 0.15)' 
      : status === 'missing' ? 'rgba(239, 68, 68, 0.15)' 
      : 'rgba(148, 163, 184, 0.15)'}`,
    boxShadow: `
      0 2px 8px ${status === 'compliant' ? 'rgba(16, 185, 129, 0.04)' 
        : status === 'missing' ? 'rgba(239, 68, 68, 0.04)' 
        : 'rgba(148, 163, 184, 0.04)'},
      inset 0 1px 0 rgba(255, 255, 255, 0.6)
    `,
    transition: 'all 0.2s ease',
  }),
  badge: (color: string) => ({
    padding: '5px 14px',
    borderRadius: '20px',
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.02em',
    textTransform: 'uppercase' as const,
    background: color === 'green' 
      ? 'linear-gradient(145deg, #10b981 0%, #34d399 50%, #4ade80 100%)'
      : color === 'red' 
      ? 'linear-gradient(145deg, #ef4444 0%, #f87171 50%, #fca5a5 100%)'
      : color === 'orange' 
      ? 'linear-gradient(145deg, #FF7A1A 0%, #FF9A4D 50%, #FFAB60 100%)'
      : 'linear-gradient(145deg, #6b7280 0%, #9ca3af 50%, #d1d5db 100%)',
    color: '#fff',
    boxShadow: `
      0 3px 10px ${color === 'green' ? 'rgba(16, 185, 129, 0.35)'
        : color === 'red' ? 'rgba(239, 68, 68, 0.35)'
        : color === 'orange' ? 'rgba(255, 122, 26, 0.35)'
        : 'rgba(107, 114, 128, 0.25)'},
      inset 0 1px 0 rgba(255, 255, 255, 0.25)
    `,
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.15)',
  }),
};

// Parameter name mapping for different methodologies
const PARAM_NAMES: Record<string, Record<string, string>> = {
  puro: {
    reversal: 'E_reversal',
    leakage: 'E_leakage', 
    embodied: 'E_ECO',
    sourceEligibility: 'F_eligible_source',
    biomassEligibility: 'F_eligible_biomass',
    uncertainty: 'overall_uncertainty',
    totalEmissions: 'E_project',
  },
  isometric: {
    reversal: 'CO2e_Leakage',
    leakage: 'CO2e_Leakage',
    embodied: 'CO2e_Embodied',
    sourceEligibility: 'biogenic_fraction',
    biomassEligibility: 'biomass_fraction',
    uncertainty: 'measurement_error',
    totalEmissions: 'total_emissions',
  }
};

const getMethodologyKey = (): string => {
  if (typeof window === 'undefined') return 'puro';
  const methodology = localStorage.getItem('selectedMethodology') || localStorage.getItem('methodology') || '';
  const registry = localStorage.getItem('selectedRegistry') || localStorage.getItem('registry') || '';
  const isIsometric = methodology?.toLowerCase().includes('iso') || registry?.toLowerCase().includes('isometric');
  return isIsometric ? 'isometric' : 'puro';
};

const getParamName = (key: string): string => {
  const methodologyKey = getMethodologyKey();
  return PARAM_NAMES[methodologyKey]?.[key] || PARAM_NAMES.puro[key] || key;
};

// ============================================================================
// TAB CONFIG
// ============================================================================
const TAB_CONFIG = [
  { key: 'dashboard', label: 'Dashboard', icon: <AuditOutlined /> },
  { key: 'isometric', label: 'Isometric Sync', icon: <ThunderboltOutlined /> },
  { key: 'reversals', label: 'Reversal Events', icon: <AlertOutlined /> },
  { key: 'permits', label: 'Storage Permits', icon: <FileTextOutlined /> },
  { key: 'biomass', label: 'Biomass', icon: <BranchesOutlined /> },
  { key: 'radiocarbon', label: 'Radiocarbon', icon: <ExperimentOutlined /> },
  { key: 'uncertainty', label: 'Uncertainty', icon: <LineChartOutlined /> },
  { key: 'embodied', label: 'Embodied', icon: <CloudServerOutlined /> },
];

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export default function ComplianceStep() {
  const [loading, setLoading] = useState(true);
  const [subprojectId, setSubprojectId] = useState<string>('');
  const [dashboard, setDashboard] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [methodology, setMethodology] = useState<string>('');
  const [registry, setRegistry] = useState<string>('');
  const { setCurrent } = useAppContext();
  
  useEffect(() => {
    const storedSubprojectId = localStorage.getItem('subProjectId') || localStorage.getItem('selectedSubprojectId');
    const storedMethodology = localStorage.getItem('selectedMethodology') || localStorage.getItem('methodology') || '';
    const storedRegistry = localStorage.getItem('selectedRegistry') || localStorage.getItem('registry') || '';
    
    if (storedSubprojectId) setSubprojectId(storedSubprojectId);
    setMethodology(storedMethodology);
    setRegistry(storedRegistry);
    setLoading(false);
  }, []);
  
  // Re-fetch dashboard when subprojectId changes or when switching back to dashboard tab
  useEffect(() => {
    if (subprojectId && (activeTab === 'dashboard')) {
      loadDashboard();
    }
  }, [subprojectId, activeTab]);
  
  const loadDashboard = async () => {
    try {
      const result = await getComplianceDashboard(subprojectId);
      if (result.success) setDashboard(result.compliance);
    } catch (error) {
      console.error('Error loading dashboard:', error);
    }
  };

  if (loading) {
    return (
      <div style={{ ...styles.pageContainer, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center' }}>
          <Spin size="large" />
          <div style={{ marginTop: 20, color: '#64748b', fontSize: 15 }}>Loading compliance data...</div>
        </div>
      </div>
    );
  }

  if (!subprojectId) {
    return (
      <div style={{ ...styles.pageContainer, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ textAlign: 'center' }}>
          <Empty description={<span style={{ color: '#64748b' }}>No project selected</span>} />
          <Button type="primary" onClick={() => setCurrent(1)} style={{ ...styles.primaryButton, marginTop: 20 }}>
            Go to Project Management
          </Button>
        </div>
      </div>
    );
  }

  const renderTabContent = () => {
    switch (activeTab) {
      case 'dashboard': return <ComplianceDashboardTab subprojectId={subprojectId} dashboard={dashboard} onRefresh={loadDashboard} />;
      case 'isometric': return <IsometricSyncTab />;
      case 'reversals': return <ReversalEventsTab subprojectId={subprojectId} onRefresh={loadDashboard} />;
      case 'permits': return <StoragePermitsTab subprojectId={subprojectId} onRefresh={loadDashboard} />;
      case 'biomass': return <BiomassSustainabilityTab subprojectId={subprojectId} onRefresh={loadDashboard} />;
      case 'radiocarbon': return <RadiocarbonTab subprojectId={subprojectId} onRefresh={loadDashboard} />;
      case 'uncertainty': return <UncertaintyTab subprojectId={subprojectId} onRefresh={loadDashboard} />;
      case 'embodied': return <EmbodiedEmissionsTab subprojectId={subprojectId} onRefresh={loadDashboard} />;
      default: return null;
    }
  };

  return (
    <div style={styles.pageContainer}>
      {/* Header */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.headerTitle}>
            <SafetyCertificateOutlined style={{ marginRight: 12 }} />
            Compliance Verification
          </h1>
          <p style={styles.headerSubtitle}>
            Complete all compliance checks for {methodology || registry || 'your carbon registry'} certification
          </p>
        </div>
        <Button 
          type="primary" 
          size="large"
          onClick={() => setCurrent(5)}
          style={styles.primaryButton}
          icon={<RightOutlined />}
        >
          Continue to Data Validation
        </Button>
      </div>

      {/* Modern Tabs */}
      <div style={styles.tabsContainer}>
        {TAB_CONFIG.map(tab => (
          <button
            key={tab.key}
            style={styles.tab(activeTab === tab.key)}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={styles.contentCard}>
        {renderTabContent()}
      </div>
    </div>
  );
}

// ============================================================================
// COMPLIANCE DASHBOARD TAB
// ============================================================================
function ComplianceDashboardTab({ subprojectId, dashboard, onRefresh }: { 
  subprojectId: string; dashboard: any; onRefresh: () => void;
}) {
  if (!dashboard) {
    return <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /></div>;
  }

  const percentage = dashboard.percentage || 0;
  const statusConfig = {
    FULLY_COMPLIANT: { color: '#10b981', label: 'Fully Compliant', bg: 'rgba(16, 185, 129, 0.1)' },
    MOSTLY_COMPLIANT: { color: '#f59e0b', label: 'Mostly Compliant', bg: 'rgba(245, 158, 11, 0.1)' },
    NEEDS_ATTENTION: { color: '#ef4444', label: 'Needs Attention', bg: 'rgba(239, 68, 68, 0.1)' },
  };
  const status = statusConfig[dashboard.status as keyof typeof statusConfig] || statusConfig.NEEDS_ATTENTION;

  return (
    <div>
      {/* Score Section */}
      <Row gutter={32} style={{ marginBottom: 32 }}>
        <Col span={8}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            <div style={styles.progressRing(percentage)}>
              <div style={styles.progressInner}>
                <span style={{ fontSize: 28, fontWeight: 700, color: '#FF7A1A' }}>{percentage}%</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 14, color: '#64748b', marginBottom: 4 }}>Compliance Score</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b' }}>{dashboard.score}</div>
              <div style={{ 
                display: 'inline-block', 
                padding: '4px 12px', 
                borderRadius: 20, 
                background: status.bg, 
                color: status.color,
                fontWeight: 600,
                fontSize: 12,
                marginTop: 8
              }}>
                {status.label}
              </div>
            </div>
          </div>
        </Col>
        <Col span={16}>
          <div style={{ display: 'flex', gap: 16 }}>
            {[
              { label: 'Checks Passed', value: dashboard.checks?.filter((c: any) => c.status === 'compliant').length || 0, color: '#10b981' },
              { label: 'Missing', value: dashboard.checks?.filter((c: any) => c.status === 'missing').length || 0, color: '#ef4444' },
              { label: 'N/A', value: dashboard.checks?.filter((c: any) => c.status === 'not_applicable').length || 0, color: '#94a3b8' },
            ].map((stat, i) => (
              <div key={i} style={{ ...styles.statCard, flex: 1, textAlign: 'center' }}>
                <div style={{ ...styles.statValue, color: stat.color }}>{stat.value}</div>
                <div style={styles.statLabel}>{stat.label}</div>
              </div>
            ))}
          </div>
        </Col>
      </Row>

      {/* Checklist */}
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#1e293b' }}>Compliance Checklist</h3>
        <Button icon={<ReloadOutlined />} onClick={onRefresh} style={{ borderRadius: 8 }}>Refresh</Button>
      </div>

      <div>
        {dashboard.checks?.map((check: any, index: number) => (
          <div key={index} style={styles.checklistItem(check.status)}>
            {check.status === 'compliant' ? (
              <CheckCircleOutlined style={{ fontSize: 20, color: '#10b981' }} />
            ) : check.status === 'missing' ? (
              <ExclamationCircleOutlined style={{ fontSize: 20, color: '#ef4444' }} />
            ) : (
              <CloseCircleOutlined style={{ fontSize: 20, color: '#94a3b8' }} />
            )}
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: '#1e293b', fontSize: 14 }}>{check.item}</div>
              <div style={{ fontSize: 13, color: '#64748b' }}>{check.detail}</div>
            </div>
            <span style={styles.badge(check.status === 'compliant' ? 'green' : check.status === 'missing' ? 'red' : 'gray')}>
              {check.status === 'compliant' ? 'Complete' : check.status === 'missing' ? 'Missing' : 'N/A'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// REVERSAL EVENTS TAB
// ============================================================================
function ReversalEventsTab({ subprojectId, onRefresh }: { subprojectId: string; onRefresh?: () => void }) {
  const [events, setEvents] = useState<ReversalEvent[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ReversalEvent | null>(null);
  const [form] = Form.useForm();
  
  useEffect(() => { loadEvents(); }, [subprojectId]);
  
  const loadEvents = async () => {
    setLoading(true);
    try {
      const result = await getReversalEvents(subprojectId);
      if (result.success) { setEvents(result.events); setSummary(result.summary); }
    } catch (error) { message.error('Failed to load events'); }
    finally { setLoading(false); }
  };
  
  const handleSubmit = async (values: any) => {
    try {
      const formattedValues = {
        ...values,
        t_start: values.t_start?.toISOString(),
        t_end: values.t_end?.toISOString(),
      };
      
      if (editingEvent) {
        const result = await updateReversalEvent(editingEvent.event_id!, formattedValues);
        if (result.success) { 
          message.success('Event updated'); 
          handleModalClose(); 
          loadEvents(); 
          if (onRefresh) onRefresh();
        }
      } else {
        const result = await createReversalEvent(subprojectId, formattedValues);
        if (result.success) { 
          message.success('Event logged'); 
          handleModalClose(); 
          loadEvents(); 
          if (onRefresh) onRefresh();
        }
      }
    } catch (error) { message.error('Failed to save event'); }
  };
  
  const handleEdit = (record: ReversalEvent) => {
    setEditingEvent(record);
    form.setFieldsValue({
      event_type: record.event_type,
      t_start: record.t_start ? dayjs(record.t_start) : null,
      r_flux_rate: record.r_flux_rate,
      m_co2e_total: record.m_co2e_total,
      remedial_measures: record.remedial_measures,
    });
    setModalVisible(true);
  };
  
  const handleDelete = async (eventId: string) => {
    try { 
      await deleteReversalEvent(eventId); 
      message.success('Event deleted'); 
      loadEvents(); 
      if (onRefresh) onRefresh();
    } 
    catch (error) { message.error('Failed to delete'); }
  };
  
  const handleModalClose = () => { setModalVisible(false); setEditingEvent(null); form.resetFields(); };

  const columns = [
    { title: 'Event ID', dataIndex: 'event_id', key: 'event_id', width: 150, 
      render: (id: string) => <code style={{ fontSize: 11, background: '#f1f5f9', padding: '2px 8px', borderRadius: 4 }}>{id?.slice(-12)}</code> },
    { title: 'Type', dataIndex: 'event_type', key: 'event_type',
      render: (type: string) => <span style={styles.badge('orange')}>{type?.replace(/_/g, ' ')}</span> },
    { title: 'Start Date', dataIndex: 't_start', key: 't_start', render: (d: string) => d && dayjs(d).isValid() ? dayjs(d).format('MMM DD, YYYY') : '—' },
    { title: 'Emissions', dataIndex: 'm_co2e_total', key: 'm_co2e_total',
      render: (v: number) => <span style={{ fontWeight: 700, color: '#ef4444' }}>{(Number(v) || 0).toFixed(2)} tCO2e</span> },
    { title: 'Status', dataIndex: 'remediation_complete', key: 'remediation_complete',
      render: (c: boolean) => <span style={styles.badge(c ? 'green' : 'red')}>{c ? 'Remediated' : 'Open'}</span> },
    { title: 'Actions', key: 'actions', width: 120,
      render: (_: any, record: ReversalEvent) => (
        <Space>
          <Button size="small" type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
          <Popconfirm title="Delete this event?" onConfirm={() => handleDelete(record.event_id!)}>
            <Button size="small" type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      )}
  ];

  return (
    <div>
      <div style={styles.alertBanner('info')}>
        <AlertOutlined style={{ fontSize: 18, color: '#0284c7' }} />
        <span style={{ color: '#0369a1', fontSize: 14 }}>
          Track CO2 releases from storage. Total <strong>{getParamName('reversal')}</strong> is auto-calculated.
        </span>
      </div>

      <Row gutter={16} style={{ marginBottom: 24 }}>
        {[
          { label: 'Total Events', value: summary.total_events || 0, color: '#FF7A1A' },
          { label: `${getParamName('reversal')}`, value: `${(summary.total_e_reversal || 0).toFixed(2)} tCO2e`, color: '#ef4444' },
          { label: 'Open Events', value: summary.open_events || 0, color: summary.open_events > 0 ? '#f59e0b' : '#10b981' },
        ].map((stat, i) => (
          <Col span={8} key={i}>
            <div style={styles.statCard}>
              <div style={{ ...styles.statValue, color: stat.color }}>{stat.value}</div>
              <div style={styles.statLabel}>{stat.label}</div>
            </div>
          </Col>
        ))}
      </Row>

      <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)} style={{ ...styles.primaryButton, marginBottom: 20 }}>
        Log Reversal Event
      </Button>

      <div style={styles.tableContainer}>
        <Table columns={columns} dataSource={events} rowKey="event_id" loading={loading} size="small" pagination={{ pageSize: 5 }} />
      </div>

      <Modal 
        title={null} 
        open={modalVisible} 
        onCancel={handleModalClose} 
        footer={null} 
        width={720}
        centered
        className={stylesModule.customModal}
        styles={{ body: { padding: 0 } }}
      >
        <div className={`${stylesModule.modalHeader} ${editingEvent ? stylesModule.modalHeaderBlue : stylesModule.modalHeaderOrange}`}>
          <div className={stylesModule.modalHeaderContent}>
            <h2 className={stylesModule.modalHeaderTitle}>{editingEvent ? "Edit Event" : "Log Reversal Event"}</h2>
            <p className={stylesModule.modalHeaderSubtitle}>Track CO2 releases from storage</p>
          </div>
        </div>
        <div className={stylesModule.modalBody}>
          <Form form={form} layout="vertical" onFinish={handleSubmit}>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="event_type" label={<span className={stylesModule.formLabel}>Event Type</span>} rules={[{ required: true }]}>
                  <Select placeholder="Select type" size="large">
                    <Select.Option value="storage_leakage">Storage Leakage</Select.Option>
                    <Select.Option value="pipeline_leakage">Pipeline Leakage</Select.Option>
                    <Select.Option value="well_integrity_failure">Well Integrity Failure</Select.Option>
                    <Select.Option value="seismic_event">Seismic Event</Select.Option>
                    <Select.Option value="equipment_failure">Equipment Failure</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="t_start" label={<span className={stylesModule.formLabel}>Event Start</span>} rules={[{ required: true }]}>
                  <DatePicker showTime style={{ width: '100%' }} size="large" />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="r_flux_rate" label={<span className={stylesModule.formLabel}>Flux Rate (tCO2e/day)</span>}>
                  <InputNumber style={{ width: '100%' }} min={0} step={0.001} size="large" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="m_co2e_total" label={<span className={stylesModule.formLabel}>Total Emissions (tCO2e)</span>}>
                  <InputNumber style={{ width: '100%' }} min={0} step={0.01} size="large" />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item name="remedial_measures" label={<span className={stylesModule.formLabel}>Remedial Measures</span>}>
              <TextArea rows={3} placeholder="Describe actions taken to address the event..." style={{ borderRadius: 16 }} />
            </Form.Item>
          </Form>
        </div>
        <div className={stylesModule.modalFooter}>
          <Button size="large" onClick={handleModalClose}>Cancel</Button>
          <Button type="primary" size="large" onClick={() => form.submit()}>{editingEvent ? 'Update' : 'Log Event'}</Button>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// STORAGE PERMITS TAB
// ============================================================================
function StoragePermitsTab({ subprojectId, onRefresh }: { subprojectId: string; onRefresh?: () => void }) {
  const [permits, setPermits] = useState<StoragePermit[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingPermit, setEditingPermit] = useState<StoragePermit | null>(null);
  const [form] = Form.useForm();
  
  useEffect(() => { loadPermits(); }, [subprojectId]);
  
  const loadPermits = async () => {
    setLoading(true);
    try {
      const result = await getStoragePermits(subprojectId);
      if (result.success) { setPermits(result.permits); setSummary(result.summary); setAlerts(result.alerts || []); }
    } catch (error) { message.error('Failed to load permits'); }
    finally { setLoading(false); }
  };
  
  const handleSubmit = async (values: any) => {
    try {
      const formattedValues = {
        ...values,
        issue_date: values.issue_date?.format('YYYY-MM-DD'),
        expiry_date: values.expiry_date?.format('YYYY-MM-DD')
      };
      
      if (editingPermit) {
        const result = await updateStoragePermit(String(editingPermit.id), formattedValues);
        if (result.success) { 
          message.success('Permit updated'); 
          handleModalClose(); 
          loadPermits(); 
          if (onRefresh) onRefresh();
        }
      } else {
        const result = await createStoragePermit(subprojectId, formattedValues);
        if (result.success) { 
          message.success('Permit added'); 
          handleModalClose(); 
          loadPermits(); 
          if (onRefresh) onRefresh();
        }
      }
    } catch (error) { message.error('Failed to save permit'); }
  };
  
  const handleEdit = (record: StoragePermit) => {
    setEditingPermit(record);
    form.setFieldsValue({
      permit_number: record.permit_number,
      permit_type: record.permit_type,
      issuing_authority: record.issuing_authority,
      issue_date: record.issue_date ? dayjs(record.issue_date) : null,
      expiry_date: record.expiry_date ? dayjs(record.expiry_date) : null,
      storage_type: record.storage_type,
    });
    setModalVisible(true);
  };
  
  const handleDelete = async (id: number) => {
    try { 
      await deleteStoragePermit(String(id)); 
      message.success('Permit deleted'); 
      loadPermits(); 
      if (onRefresh) onRefresh();
    } 
    catch (error) { message.error('Failed to delete'); }
  };
  
  const handleModalClose = () => { setModalVisible(false); setEditingPermit(null); form.resetFields(); };

  const columns = [
    { title: 'Permit Number', dataIndex: 'permit_number', key: 'permit_number', render: (p: string) => <strong>{p}</strong> },
    { title: 'Type', dataIndex: 'permit_type', key: 'permit_type', render: (t: string) => <span style={styles.badge('orange')}>{t?.replace(/_/g, ' ')}</span> },
    { title: 'Authority', dataIndex: 'issuing_authority', key: 'issuing_authority' },
    { title: 'Expiry', dataIndex: 'expiry_date', key: 'expiry_date', render: (d: string) => d ? dayjs(d).format('MMM DD, YYYY') : '-' },
    { title: 'Status', dataIndex: 'status', key: 'status', render: (s: string) => <span style={styles.badge(s === 'active' ? 'green' : 'red')}>{s?.toUpperCase()}</span> },
    { title: 'Actions', key: 'actions', width: 120,
      render: (_: any, record: StoragePermit) => (
        <Space>
          <Button size="small" type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
          <Popconfirm title="Delete this permit?" onConfirm={() => handleDelete(record.id!)}>
            <Button size="small" type="text" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      )}
  ];

  return (
    <div>
      <div style={styles.alertBanner('info')}>
        <FileTextOutlined style={{ fontSize: 18, color: '#0284c7' }} />
        <span style={{ color: '#0369a1', fontSize: 14 }}>Track regulatory permits for geological storage. Active permits required for CORC issuance.</span>
      </div>

      {alerts.length > 0 && (
        <div style={styles.alertBanner('warning')}>
          <WarningOutlined style={{ fontSize: 18, color: '#d97706' }} />
          <span style={{ color: '#b45309', fontSize: 14 }}>{alerts.length} permit(s) expiring within 90 days</span>
        </div>
      )}

      <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)} style={{ ...styles.primaryButton, marginBottom: 20 }}>
        Add Permit
      </Button>

      <div style={styles.tableContainer}>
        <Table columns={columns} dataSource={permits} rowKey="id" loading={loading} size="small" pagination={{ pageSize: 5 }} />
      </div>

      <Modal 
        title={null} 
        open={modalVisible} 
        onCancel={handleModalClose} 
        footer={null} 
        width={720}
        centered
        className={stylesModule.customModal}
        styles={{ body: { padding: 0 } }}
      >
        <div className={`${stylesModule.modalHeader} ${editingPermit ? stylesModule.modalHeaderBlue : stylesModule.modalHeaderOrange}`}>
          <div className={stylesModule.modalHeaderContent}>
            <h2 className={stylesModule.modalHeaderTitle}>{editingPermit ? "Edit Permit" : "Add Storage Permit"}</h2>
            <p className={stylesModule.modalHeaderSubtitle}>Regulatory compliance for geological storage</p>
          </div>
        </div>
        <div className={stylesModule.modalBody}>
          <Form form={form} layout="vertical" onFinish={handleSubmit}>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="permit_number" label={<span className={stylesModule.formLabel}>Permit Number</span>} rules={[{ required: true }]}>
                  <Input size="large" placeholder="e.g. PER-2024-001" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="permit_type" label={<span className={stylesModule.formLabel}>Permit Type</span>} rules={[{ required: true }]}>
                  <Select size="large" placeholder="Select type">
                    <Select.Option value="storage_permit">Storage Permit</Select.Option>
                    <Select.Option value="environmental_permit">Environmental Permit</Select.Option>
                    <Select.Option value="injection_permit">Injection Permit</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="issuing_authority" label={<span className={stylesModule.formLabel}>Issuing Authority</span>} rules={[{ required: true }]}>
                  <Input size="large" placeholder="e.g. EPA, Ministry of Environment" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="issue_date" label={<span className={stylesModule.formLabel}>Issue Date</span>} rules={[{ required: true }]}>
                  <DatePicker style={{ width: '100%' }} size="large" />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="expiry_date" label={<span className={stylesModule.formLabel}>Expiry Date</span>}>
                  <DatePicker style={{ width: '100%' }} size="large" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="storage_type" label={<span className={stylesModule.formLabel}>Storage Type</span>}>
                  <Select size="large" placeholder="Select type">
                    <Select.Option value="saline_aquifer">Saline Aquifer</Select.Option>
                    <Select.Option value="mafic_ultramafic_formation">Mafic/Ultramafic Formation</Select.Option>
                    <Select.Option value="mineral_carbonation">Mineral Carbonation</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </div>
        <div className={stylesModule.modalFooter}>
          <Button size="large" onClick={handleModalClose}>Cancel</Button>
          <Button type="primary" size="large" onClick={() => form.submit()}>{editingPermit ? 'Update' : 'Add Permit'}</Button>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// BIOMASS SUSTAINABILITY TAB
// ============================================================================
function BiomassSustainabilityTab({ subprojectId, onRefresh }: { subprojectId: string; onRefresh?: () => void }) {
  const [records, setRecords] = useState<BiomassSustainability[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [form] = Form.useForm();
  
  useEffect(() => { loadRecords(); }, [subprojectId]);
  
  const loadRecords = async () => {
    setLoading(true);
    try {
      const result = await getBiomassSustainability(subprojectId);
      if (result.success) { setRecords(result.records); setSummary(result.summary); }
    } catch (error) { message.error('Failed to load records'); }
    finally { setLoading(false); }
  };
  
  const handleCreate = async (values: any) => {
    try {
      const result = await createBiomassSustainability(subprojectId, values);
      if (result.success) { 
        message.success('Record added'); 
        setModalVisible(false); 
        form.resetFields(); 
        loadRecords(); 
        if (onRefresh) onRefresh();
      }
    } catch (error) { message.error('Failed to create record'); }
  };

  const handleDelete = async (id: number) => {
    try { 
      await deleteBiomassSustainability(String(id)); 
      message.success('Deleted'); 
      loadRecords(); 
      if (onRefresh) onRefresh();
    } 
    catch (error) { message.error('Failed to delete'); }
  };
  
  const columns = [
    { title: 'Feedstock', dataIndex: 'feedstock_type', key: 'feedstock_type', render: (t: string) => t?.replace(/_/g, ' ') },
    { title: 'Supplier', dataIndex: 'supplier_name', key: 'supplier_name' },
    { title: 'Certification', dataIndex: 'certification_type', key: 'certification_type', 
      render: (c: string) => c ? <span style={styles.badge('green')}>{c}</span> : <span style={styles.badge('gray')}>None</span> },
    { title: getParamName('biomassEligibility'), dataIndex: 'f_eligible_biomass', key: 'f_eligible_biomass', 
      render: (v: number) => <strong>{((v || 1) * 100).toFixed(0)}%</strong> },
    { title: '', key: 'actions', width: 60,
      render: (_: any, record: BiomassSustainability) => (
        <Popconfirm title="Delete?" onConfirm={() => handleDelete(record.id!)}>
          <Button size="small" type="text" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      )}
  ];

  return (
    <div>
      <div style={styles.alertBanner('info')}>
        <BranchesOutlined style={{ fontSize: 18, color: '#0284c7' }} />
        <span style={{ color: '#0369a1', fontSize: 14 }}>Required for BECCS/Bio-CCS projects. DACCS projects can skip this.</span>
      </div>

      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={12}>
          <div style={styles.statCard}>
            <div style={styles.statValue}>{((summary.calculated_f_eligible_biomass || 1) * 100).toFixed(0)}%</div>
            <div style={styles.statLabel}>{getParamName('biomassEligibility')}</div>
          </div>
        </Col>
        <Col span={12}>
          <div style={styles.statCard}>
            <div style={styles.statValue}>{summary.total_feedstocks || 0}</div>
            <div style={styles.statLabel}>Total Feedstocks</div>
          </div>
        </Col>
      </Row>

      <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)} style={{ ...styles.primaryButton, marginBottom: 20 }}>
        Add Feedstock
      </Button>

      <div style={styles.tableContainer}>
        <Table columns={columns} dataSource={records} rowKey="id" loading={loading} size="small" pagination={{ pageSize: 5 }} />
      </div>

      <Modal 
        title={null} 
        open={modalVisible} 
        onCancel={() => setModalVisible(false)} 
        footer={null} 
        width={720}
        centered
        className={stylesModule.customModal}
        styles={{ body: { padding: 0 } }}
      >
        <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderOrange}`}>
          <div className={stylesModule.modalHeaderContent}>
            <h2 className={stylesModule.modalHeaderTitle}>Add Biomass Feedstock</h2>
            <p className={stylesModule.modalHeaderSubtitle}>Sustainability verification for BECCS</p>
          </div>
        </div>
        <div className={stylesModule.modalBody}>
          <Form form={form} layout="vertical" onFinish={handleCreate}>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="feedstock_type" label={<span className={stylesModule.formLabel}>Feedstock Type</span>} rules={[{ required: true }]}>
                  <Select size="large" placeholder="Select type">
                    <Select.Option value="agricultural_residues">Agricultural Residues</Select.Option>
                    <Select.Option value="forestry_residues">Forestry Residues</Select.Option>
                    <Select.Option value="energy_crops">Energy Crops</Select.Option>
                    <Select.Option value="municipal_waste">Municipal Waste</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="supplier_name" label={<span className={stylesModule.formLabel}>Supplier</span>}>
                  <Input size="large" placeholder="Feedstock supplier name" />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="certification_type" label={<span className={stylesModule.formLabel}>Certification</span>}>
                  <Select allowClear size="large" placeholder="Select certification">
                    <Select.Option value="FSC">FSC</Select.Option>
                    <Select.Option value="PEFC">PEFC</Select.Option>
                    <Select.Option value="SBP">SBP</Select.Option>
                    <Select.Option value="ISCC">ISCC</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="f_eligible_biomass" label={<span className={stylesModule.formLabel}>Eligibility (0-1)</span>}>
                  <InputNumber style={{ width: '100%' }} min={0} max={1} step={0.01} size="large" />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </div>
        <div className={stylesModule.modalFooter}>
          <Button size="large" onClick={() => setModalVisible(false)}>Cancel</Button>
          <Button type="primary" size="large" onClick={() => form.submit()}>Add Feedstock</Button>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// RADIOCARBON TAB
// ============================================================================
function RadiocarbonTab({ subprojectId, onRefresh }: { subprojectId: string; onRefresh?: () => void }) {
  const [analyses, setAnalyses] = useState<RadiocarbonAnalysis[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [form] = Form.useForm();
  
  useEffect(() => { loadAnalyses(); }, [subprojectId]);
  
  const loadAnalyses = async () => {
    setLoading(true);
    try {
      const result = await getRadiocarbonAnalysis(subprojectId);
      if (result.success) { setAnalyses(result.analyses); setSummary(result.summary); }
    } catch (error) { message.error('Failed to load analyses'); }
    finally { setLoading(false); }
  };
  
  const handleCreate = async (values: any) => {
    try {
      const result = await createRadiocarbonAnalysis(subprojectId, {
        ...values,
        sample_date: values.sample_date?.format('YYYY-MM-DD'),
        analysis_date: values.analysis_date?.format('YYYY-MM-DD')
      });
      if (result.success) { 
        message.success('Analysis added'); 
        setModalVisible(false); 
        form.resetFields(); 
        loadAnalyses(); 
        if (onRefresh) onRefresh();
      }
    } catch (error) { message.error('Failed to create analysis'); }
  };

  const handleDelete = async (id: number) => {
    try { 
      await deleteRadiocarbonAnalysis(String(id)); 
      message.success('Deleted'); 
      loadAnalyses(); 
      if (onRefresh) onRefresh();
    } 
    catch (error) { message.error('Failed to delete'); }
  };
  
  const columns = [
    { title: 'Sample ID', dataIndex: 'sample_id', key: 'sample_id' },
    { title: 'Method', dataIndex: 'analysis_method', key: 'analysis_method', render: (m: string) => <span style={styles.badge('orange')}>{m}</span> },
    { title: 'Laboratory', dataIndex: 'laboratory_name', key: 'laboratory_name' },
    { title: 'Biogenic %', dataIndex: 'biogenic_fraction', key: 'biogenic_fraction', render: (v: number) => <strong>{((v || 0) * 100).toFixed(1)}%</strong> },
    { title: getParamName('sourceEligibility'), dataIndex: 'f_eligible_source', key: 'f_eligible_source', render: (v: number) => <strong>{((v || 0) * 100).toFixed(1)}%</strong> },
    { title: '', key: 'actions', width: 60,
      render: (_: any, record: RadiocarbonAnalysis) => (
        <Popconfirm title="Delete?" onConfirm={() => handleDelete(record.id!)}>
          <Button size="small" type="text" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      )}
  ];

  return (
    <div>
      <div style={styles.alertBanner('info')}>
        <ExperimentOutlined style={{ fontSize: 18, color: '#0284c7' }} />
        <span style={{ color: '#0369a1', fontSize: 14 }}>14C analysis determines biogenic carbon content for mixed-source CO2.</span>
      </div>

      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={12}>
          <div style={styles.statCard}>
            <div style={styles.statValue}>{((summary.latest_f_eligible_source || 0) * 100).toFixed(1)}%</div>
            <div style={styles.statLabel}>{getParamName('sourceEligibility')}</div>
          </div>
        </Col>
        <Col span={12}>
          <div style={styles.statCard}>
            <div style={styles.statValue}>{summary.total_analyses || 0}</div>
            <div style={styles.statLabel}>Total Analyses</div>
          </div>
        </Col>
      </Row>

      <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)} style={{ ...styles.primaryButton, marginBottom: 20 }}>
        Add Analysis
      </Button>

      <div style={styles.tableContainer}>
        <Table columns={columns} dataSource={analyses} rowKey="id" loading={loading} size="small" pagination={{ pageSize: 5 }} />
      </div>

      <Modal 
        title={null} 
        open={modalVisible} 
        onCancel={() => setModalVisible(false)} 
        footer={null} 
        width={720}
        centered
        className={stylesModule.customModal}
        styles={{ body: { padding: 0 } }}
      >
        <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderOrange}`}>
          <div className={stylesModule.modalHeaderContent}>
            <h2 className={stylesModule.modalHeaderTitle}>Add Radiocarbon Analysis</h2>
            <p className={stylesModule.modalHeaderSubtitle}>Isotopic verification of biogenic carbon</p>
          </div>
        </div>
        <div className={stylesModule.modalBody}>
          <Form form={form} layout="vertical" onFinish={handleCreate}>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="sample_id" label={<span className={stylesModule.formLabel}>Sample ID</span>} rules={[{ required: true }]}>
                  <Input size="large" placeholder="e.g. SAMP-001" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="analysis_method" label={<span className={stylesModule.formLabel}>Analysis Method</span>} rules={[{ required: true }]}>
                  <Select size="large" placeholder="Select method">
                    <Select.Option value="ISO_13833">ISO 13833</Select.Option>
                    <Select.Option value="ASTM_D6866">ASTM D6866</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="laboratory_name" label={<span className={stylesModule.formLabel}>Laboratory</span>} rules={[{ required: true }]}>
                  <Input size="large" placeholder="Laboratory name" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="sample_date" label={<span className={stylesModule.formLabel}>Sample Date</span>} rules={[{ required: true }]}>
                  <DatePicker style={{ width: '100%' }} size="large" />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="analysis_date" label={<span className={stylesModule.formLabel}>Analysis Date</span>} rules={[{ required: true }]}>
                  <DatePicker style={{ width: '100%' }} size="large" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="biogenic_fraction" label={<span className={stylesModule.formLabel}>Biogenic Fraction (0-1)</span>} rules={[{ required: true }]}>
                  <InputNumber style={{ width: '100%' }} min={0} max={1} step={0.01} size="large" />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </div>
        <div className={stylesModule.modalFooter}>
          <Button size="large" onClick={() => setModalVisible(false)}>Cancel</Button>
          <Button type="primary" size="large" onClick={() => form.submit()}>Add Analysis</Button>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// UNCERTAINTY TAB
// ============================================================================
function UncertaintyTab({ subprojectId, onRefresh }: { subprojectId: string; onRefresh?: () => void }) {
  const [assessments, setAssessments] = useState<UncertaintyAssessment[]>([]);
  const [latest, setLatest] = useState<UncertaintyAssessment | null>(null);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [form] = Form.useForm();
  
  useEffect(() => { loadAssessments(); }, [subprojectId]);
  
  const loadAssessments = async () => {
    setLoading(true);
    try {
      const result = await getUncertaintyAssessments(subprojectId);
      if (result.success) { setAssessments(result.assessments); setLatest(result.latest); }
    } catch (error) { message.error('Failed to load assessments'); }
    finally { setLoading(false); }
  };
  
  const handleCreate = async (values: any) => {
    try {
      const result = await createUncertaintyAssessment(subprojectId, {
        ...values,
        monitoring_period_start: values.monitoring_period_start?.format('YYYY-MM-DD'),
        monitoring_period_end: values.monitoring_period_end?.format('YYYY-MM-DD')
      });
      if (result.success) { 
        message.success('Assessment added'); 
        setModalVisible(false); 
        form.resetFields(); 
        loadAssessments(); 
        if (onRefresh) onRefresh();
      }
    } catch (error) { message.error('Failed to create assessment'); }
  };

  const handleDelete = async (id: number) => {
    try { 
      await deleteUncertaintyAssessment(String(id)); 
      message.success('Deleted'); 
      loadAssessments(); 
      if (onRefresh) onRefresh();
    } 
    catch (error) { message.error('Failed to delete'); }
  };
  
  const columns = [
    { title: 'Period', key: 'period', render: (_: any, r: UncertaintyAssessment) => r.monitoring_period_start && r.monitoring_period_end ? `${dayjs(r.monitoring_period_start).format('MMM YYYY')} - ${dayjs(r.monitoring_period_end).format('MMM YYYY')}` : '—' },
    { title: 'Method', dataIndex: 'quantification_method', key: 'quantification_method', render: (m: string) => <span style={styles.badge('orange')}>{m?.replace(/_/g, ' ')}</span> },
    { title: getParamName('uncertainty'), dataIndex: 'overall_uncertainty_percent', key: 'overall_uncertainty_percent', render: (v: number) => <strong>±{(Number(v) || 0).toFixed(1)}%</strong> },
    { title: '', key: 'actions', width: 60,
      render: (_: any, record: UncertaintyAssessment) => (
        <Popconfirm title="Delete?" onConfirm={() => handleDelete(record.id!)}>
          <Button size="small" type="text" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      )}
  ];

  return (
    <div>
      <div style={styles.alertBanner('info')}>
        <LineChartOutlined style={{ fontSize: 18, color: '#0284c7' }} />
        <span style={{ color: '#0369a1', fontSize: 14 }}>Quantify measurement uncertainty per ISO/GUM guidelines.</span>
      </div>

      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={12}>
          <div style={styles.statCard}>
            <div style={styles.statValue}>±{(Number(latest?.overall_uncertainty_percent) || 0).toFixed(1)}%</div>
            <div style={styles.statLabel}>Current {getParamName('uncertainty')}</div>
          </div>
        </Col>
        <Col span={12}>
          <div style={styles.statCard}>
            <div style={styles.statValue}>{assessments.length}</div>
            <div style={styles.statLabel}>Total Assessments</div>
          </div>
        </Col>
      </Row>

      <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)} style={{ ...styles.primaryButton, marginBottom: 20 }}>
        Add Assessment
      </Button>

      <div style={styles.tableContainer}>
        <Table columns={columns} dataSource={assessments} rowKey="id" loading={loading} size="small" pagination={{ pageSize: 5 }} />
      </div>

      <Modal 
        title={null} 
        open={modalVisible} 
        onCancel={() => setModalVisible(false)} 
        footer={null} 
        width={720}
        centered
        className={stylesModule.customModal}
        styles={{ body: { padding: 0 } }}
      >
        <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderOrange}`}>
          <div className={stylesModule.modalHeaderContent}>
            <h2 className={stylesModule.modalHeaderTitle}>Add Uncertainty Assessment</h2>
            <p className={stylesModule.modalHeaderSubtitle}>Quantify measurement errors and confidence</p>
          </div>
        </div>
        <div className={stylesModule.modalBody}>
          <Form form={form} layout="vertical" onFinish={handleCreate}>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="monitoring_period_start" label={<span className={stylesModule.formLabel}>Period Start</span>} rules={[{ required: true }]}>
                  <DatePicker style={{ width: '100%' }} size="large" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="monitoring_period_end" label={<span className={stylesModule.formLabel}>Period End</span>} rules={[{ required: true }]}>
                  <DatePicker style={{ width: '100%' }} size="large" />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="quantification_method" label={<span className={stylesModule.formLabel}>Method</span>} rules={[{ required: true }]}>
                  <Select size="large" placeholder="Select method">
                    <Select.Option value="variance_propagation">Variance Propagation</Select.Option>
                    <Select.Option value="monte_carlo">Monte Carlo</Select.Option>
                    <Select.Option value="expert_judgment">Expert Judgment</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="overall_uncertainty_percent" label={<span className={stylesModule.formLabel}>Uncertainty (%)</span>} rules={[{ required: true }]}>
                  <InputNumber style={{ width: '100%' }} min={0} max={100} step={0.1} size="large" />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </div>
        <div className={stylesModule.modalFooter}>
          <Button size="large" onClick={() => setModalVisible(false)}>Cancel</Button>
          <Button type="primary" size="large" onClick={() => form.submit()}>Add Assessment</Button>
        </div>
      </Modal>
    </div>
  );
}

// ============================================================================
// ISOMETRIC SYNC TAB — Live Sync Status & Monitoring Requirements
// ============================================================================
function IsometricSyncTab() {
  const [loading, setLoading] = useState(true);
  const [certifyProjects, setCertifyProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>('');
  const [monitoringReqs, setMonitoringReqs] = useState<any[]>([]);
  const [monReqLoading, setMonReqLoading] = useState(false);
  const [ghgStatements, setGhgStatements] = useState<any[]>([]);
  const [blueprints, setBlueprints] = useState<any[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Detect Isometric connection
  const isConnected = typeof window !== 'undefined' && localStorage.getItem('isometricConnected') === 'true';

  useEffect(() => {
    if (!isConnected) {
      setLoading(false);
      return;
    }
    loadIsometricData();
  }, [isConnected]);

  useEffect(() => {
    if (selectedProject) loadMonitoringRequirements(selectedProject);
  }, [selectedProject]);

  const loadIsometricData = async () => {
    setLoading(true);
    setSyncError(null);
    try {
      const [projRes, ghgRes, bpRes] = await Promise.allSettled([
        getIsometricCertifyProjects(),
        getIsometricGhgStatements(),
        getIsometricComponentBlueprints(),
      ]);
      if (projRes.status === 'fulfilled' && projRes.value.success) {
        const projects = projRes.value.data?.nodes || [];
        setCertifyProjects(projects);
        if (projects.length > 0) setSelectedProject(projects[0].id);
      }
      if (ghgRes.status === 'fulfilled' && ghgRes.value.success) {
        setGhgStatements(ghgRes.value.data?.nodes || []);
      }
      if (bpRes.status === 'fulfilled' && bpRes.value.success) {
        setBlueprints(bpRes.value.data?.nodes || bpRes.value.data || []);
      }
    } catch (err: any) {
      setSyncError(err.message || 'Failed to load Isometric data');
    } finally {
      setLoading(false);
    }
  };

  const loadMonitoringRequirements = async (projectId: string) => {
    setMonReqLoading(true);
    try {
      const result = await getIsometricMonitoringRequirements(projectId);
      if (result.success) {
        setMonitoringReqs(result.data?.nodes || result.data || []);
      }
    } catch (err: any) {
      // 404 means no monitoring requirements configured — that's OK
      if (err?.status !== 404) {
        console.warn('Monitoring requirements not available:', err.message);
      }
    } finally {
      setMonReqLoading(false);
    }
  };

  if (!isConnected) {
    return (
      <div style={{ textAlign: 'center', padding: 48 }}>
        <ExclamationCircleOutlined style={{ fontSize: 40, color: '#f59e0b', marginBottom: 16 }} />
        <Title level={4} style={{ color: '#1e293b' }}>Isometric Not Connected</Title>
        <Text type="secondary">Connect to Isometric in the Registry Selection step to enable sync.</Text>
      </div>
    );
  }

  if (loading) {
    return <div style={{ textAlign: 'center', padding: 60 }}><Spin size="large" /><div style={{ marginTop: 16, color: '#64748b' }}>Loading Isometric data...</div></div>;
  }

  const draftStatements = ghgStatements.filter((s: any) => s.status?.toLowerCase() === 'draft');
  const submittedStatements = ghgStatements.filter((s: any) => s.status?.toLowerCase() !== 'draft');

  return (
    <div>
      {syncError && (
        <div style={styles.alertBanner('warning')}>
          <WarningOutlined style={{ fontSize: 18, color: '#d97706' }} />
          <span style={{ color: '#b45309', fontSize: 14 }}>{syncError}</span>
        </div>
      )}

      <div style={styles.alertBanner('info')}>
        <ThunderboltOutlined style={{ fontSize: 18, color: '#0284c7' }} />
        <span style={{ color: '#0369a1', fontSize: 14 }}>
          Live sync status with Isometric Certify. Select a project to view monitoring requirements and submission status.
        </span>
      </div>

      {/* Project selector */}
      {certifyProjects.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <Text strong style={{ display: 'block', marginBottom: 8, fontSize: 13, color: '#64748b' }}>ISOMETRIC PROJECT</Text>
          <Select
            value={selectedProject}
            onChange={setSelectedProject}
            style={{ width: '100%' }}
            size="large"
          >
            {certifyProjects.map((p: any) => (
              <Select.Option key={p.id} value={p.id}>{p.name || p.id}</Select.Option>
            ))}
          </Select>
        </div>
      )}

      {/* Sync Summary */}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={6}>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, fontSize: 24 }}>{certifyProjects.length}</div>
            <div style={styles.statLabel}>Certify Projects</div>
          </div>
        </Col>
        <Col span={6}>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, fontSize: 24, color: '#3b82f6' }}>{ghgStatements.length}</div>
            <div style={styles.statLabel}>GHG Statements</div>
          </div>
        </Col>
        <Col span={6}>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, fontSize: 24, color: '#10b981' }}>{submittedStatements.length}</div>
            <div style={styles.statLabel}>Submitted</div>
          </div>
        </Col>
        <Col span={6}>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, fontSize: 24, color: '#f59e0b' }}>{draftStatements.length}</div>
            <div style={styles.statLabel}>Drafts</div>
          </div>
        </Col>
      </Row>

      {/* Monitoring Requirements */}
      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#1e293b' }}>
          <SafetyCertificateOutlined style={{ marginRight: 8 }} />
          Isometric Monitoring Requirements
        </h3>
        <Button icon={<ReloadOutlined />} onClick={() => selectedProject && loadMonitoringRequirements(selectedProject)} loading={monReqLoading} style={{ borderRadius: 8 }}>Refresh</Button>
      </div>

      {monReqLoading ? (
        <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>
      ) : monitoringReqs.length > 0 ? (
        <div>
          {monitoringReqs.map((req: any, index: number) => (
            <div key={index} style={styles.checklistItem(req.met ? 'compliant' : 'missing')}>
              {req.met ? (
                <CheckCircleOutlined style={{ fontSize: 20, color: '#10b981' }} />
              ) : (
                <ExclamationCircleOutlined style={{ fontSize: 20, color: '#ef4444' }} />
              )}
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, color: '#1e293b', fontSize: 14 }}>{req.name || req.key || `Requirement ${index + 1}`}</div>
                <div style={{ fontSize: 13, color: '#64748b' }}>{req.description || req.detail || 'Monitoring requirement from Isometric protocol'}</div>
              </div>
              <span style={styles.badge(req.met ? 'green' : 'red')}>
                {req.met ? 'Met' : 'Not Met'}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '24px', textAlign: 'center', background: 'rgba(148, 163, 184, 0.05)', borderRadius: 14 }}>
          <Text type="secondary">No specific monitoring requirements found for this project. Requirements are defined by the project&apos;s protocol on Isometric.</Text>
        </div>
      )}

      {/* Available Blueprints */}
      <div style={{ marginTop: 24, marginBottom: 16 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#1e293b' }}>
          <ExperimentOutlined style={{ marginRight: 8 }} />
          Available Component Blueprints ({blueprints.length})
        </h3>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {blueprints.slice(0, 20).map((bp: any, i: number) => (
          <Tooltip key={i} title={`${bp.display_name || bp.key} — ${bp.type || 'activity'}`}>
            <Tag color={bp.type === 'sequestration' || (bp.key || '').includes('sequestration') || (bp.key || '').includes('mineralization') ? 'green' : 'blue'}>
              {bp.display_name || bp.key}
            </Tag>
          </Tooltip>
        ))}
        {blueprints.length === 0 && <Text type="secondary">No blueprints loaded. They will be fetched during submission.</Text>}
      </div>

      {/* GHG Statement History */}
      {ghgStatements.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600, color: '#1e293b' }}>
            <FileTextOutlined style={{ marginRight: 8 }} />
            GHG Statement History
          </h3>
          <Table
            dataSource={ghgStatements}
            rowKey="id"
            size="small"
            pagination={{ pageSize: 5 }}
            columns={[
              { title: 'ID', dataIndex: 'id', key: 'id', width: 200, render: (id: string) => <code style={{ fontSize: 11 }}>{id?.slice(0, 24)}...</code> },
              { title: 'Status', dataIndex: 'status', key: 'status', render: (s: string) => (
                <Tag color={s === 'draft' ? 'default' : s === 'submitted' ? 'blue' : s === 'verified' ? 'green' : 'orange'}>
                  {(s || 'unknown').replace(/_/g, ' ').toUpperCase()}
                </Tag>
              )},
              { title: 'Period', key: 'period', render: (_: any, r: any) => r.reporting_period_start ? `${r.reporting_period_start} → ${r.reporting_period_end}` : '—' },
              { title: 'Project', dataIndex: 'project_id', key: 'project_id', width: 200, render: (pid: string) => {
                const proj = certifyProjects.find((p: any) => p.id === pid);
                return proj?.name || (pid ? pid.slice(0, 20) + '...' : '—');
              }},
            ]}
          />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// EMBODIED EMISSIONS TAB
// ============================================================================
function EmbodiedEmissionsTab({ subprojectId, onRefresh }: { subprojectId: string; onRefresh?: () => void }) {
  const [emissions, setEmissions] = useState<EmbodiedEmission[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [form] = Form.useForm();
  
  useEffect(() => { loadEmissions(); }, [subprojectId]);
  
  const loadEmissions = async () => {
    setLoading(true);
    try {
      const result = await getEmbodiedEmissions(subprojectId);
      if (result.success) { setEmissions(result.emissions); setSummary(result.summary); }
    } catch (error) { message.error('Failed to load emissions'); }
    finally { setLoading(false); }
  };
  
  const handleCreate = async (values: any) => {
    try {
      const result = await createEmbodiedEmission(subprojectId, values);
      if (result.success) { 
        message.success('Asset added'); 
        setModalVisible(false); 
        form.resetFields(); 
        loadEmissions(); 
        if (onRefresh) onRefresh();
      }
    } catch (error) { message.error('Failed to create emission'); }
  };

  const handleDelete = async (id: number) => {
    try { 
      await deleteEmbodiedEmission(String(id)); 
      message.success('Deleted'); 
      loadEmissions(); 
      if (onRefresh) onRefresh();
    } 
    catch (error) { message.error('Failed to delete'); }
  };
  
  const columns = [
    { title: 'Asset', dataIndex: 'asset_name', key: 'asset_name', render: (n: string) => <strong>{n}</strong> },
    { title: 'Category', dataIndex: 'asset_category', key: 'asset_category', render: (c: string) => <span style={styles.badge('gray')}>{c?.replace(/_/g, ' ')}</span> },
    { title: 'Material', dataIndex: 'material_type', key: 'material_type' },
    { title: 'Total', dataIndex: 'total_embodied_emissions_tonnes', key: 'total', render: (v: number) => `${(Number(v) || 0).toFixed(2)} tCO2e` },
    { title: 'Annual', dataIndex: 'annual_amortized_emissions', key: 'annual', render: (v: number) => <span style={{ color: '#FF7A1A', fontWeight: 600 }}>{(Number(v) || 0).toFixed(4)}</span> },
    { title: '', key: 'actions', width: 60,
      render: (_: any, record: EmbodiedEmission) => (
        <Popconfirm title="Delete?" onConfirm={() => handleDelete(record.id!)}>
          <Button size="small" type="text" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      )}
  ];

  return (
    <div>
      <div style={styles.alertBanner('info')}>
        <CloudServerOutlined style={{ fontSize: 18, color: '#0284c7' }} />
        <span style={{ color: '#0369a1', fontSize: 14 }}>Track embodied carbon in infrastructure. Emissions amortized over asset lifetime.</span>
      </div>

      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={8}>
          <div style={styles.statCard}>
            <div style={styles.statValue}>{summary.total_assets || 0}</div>
            <div style={styles.statLabel}>Total Assets</div>
          </div>
        </Col>
        <Col span={8}>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, color: '#10b981' }}>{(Number(summary.total_embodied_tonnes) || 0).toFixed(2)}</div>
            <div style={styles.statLabel}>Total Embodied (tCO2e)</div>
          </div>
        </Col>
        <Col span={8}>
          <div style={styles.statCard}>
            <div style={{ ...styles.statValue, color: '#FF7A1A' }}>{(Number(summary.total_annual_amortized_tonnes) || 0).toFixed(4)}</div>
            <div style={styles.statLabel}>Annual {getParamName('embodied')} (tCO2e/yr)</div>
          </div>
        </Col>
      </Row>

      <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalVisible(true)} style={{ ...styles.primaryButton, marginBottom: 20 }}>
        Add Asset
      </Button>

      <div style={styles.tableContainer}>
        <Table columns={columns} dataSource={emissions} rowKey="id" loading={loading} size="small" pagination={{ pageSize: 5 }} />
      </div>

      <Modal 
        title={null} 
        open={modalVisible} 
        onCancel={() => setModalVisible(false)} 
        footer={null} 
        width={720}
        centered
        className={stylesModule.customModal}
        styles={{ body: { padding: 0 } }}
      >
        <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderOrange}`}>
          <div className={stylesModule.modalHeaderContent}>
            <h2 className={stylesModule.modalHeaderTitle}>Add Embodied Emission</h2>
            <p className={stylesModule.modalHeaderSubtitle}>Infrastructure carbon footprint tracking</p>
          </div>
        </div>
        <div className={stylesModule.modalBody}>
          <Form form={form} layout="vertical" onFinish={handleCreate}>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="asset_name" label={<span className={stylesModule.formLabel}>Asset Name</span>} rules={[{ required: true }]}>
                  <Input size="large" placeholder="e.g. Capture Unit 1" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="asset_category" label={<span className={stylesModule.formLabel}>Category</span>} rules={[{ required: true }]}>
                  <Select size="large" placeholder="Select category">
                    <Select.Option value="capture_equipment">Capture Equipment</Select.Option>
                    <Select.Option value="transport_infrastructure">Transport Infrastructure</Select.Option>
                    <Select.Option value="injection_equipment">Injection Equipment</Select.Option>
                    <Select.Option value="monitoring_equipment">Monitoring Equipment</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="material_type" label={<span className={stylesModule.formLabel}>Material</span>} rules={[{ required: true }]}>
                  <Select size="large" placeholder="Select material">
                    <Select.Option value="steel">Steel</Select.Option>
                    <Select.Option value="cement">Cement</Select.Option>
                    <Select.Option value="concrete">Concrete</Select.Option>
                    <Select.Option value="aluminum">Aluminum</Select.Option>
                  </Select>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="material_quantity" label={<span className={stylesModule.formLabel}>Quantity (kg)</span>} rules={[{ required: true }]}>
                  <InputNumber style={{ width: '100%' }} min={0} size="large" />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={24}>
              <Col span={12}>
                <Form.Item name="emission_factor" label={<span className={stylesModule.formLabel}>Emission Factor (kgCO2e/kg)</span>} rules={[{ required: true }]}>
                  <InputNumber style={{ width: '100%' }} min={0} step={0.01} size="large" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="expected_lifetime_years" label={<span className={stylesModule.formLabel}>Lifetime (years)</span>}>
                  <InputNumber style={{ width: '100%' }} min={1} max={100} size="large" />
                </Form.Item>
              </Col>
            </Row>
          </Form>
        </div>
        <div className={stylesModule.modalFooter}>
          <Button size="large" onClick={() => setModalVisible(false)}>Cancel</Button>
          <Button type="primary" size="large" onClick={() => form.submit()}>Add Asset</Button>
        </div>
      </Modal>
    </div>
  );
}
