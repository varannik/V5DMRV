'use client';

import React, { useState, useEffect } from 'react';
import { Card, Progress, Tag, Button, Tooltip, Badge, Statistic, Row, Col, Alert, Timeline, Modal, List } from 'antd';
import {
  CheckCircleOutlined,
  WarningOutlined,
  CloseCircleOutlined,
  InfoCircleOutlined,
  SyncOutlined,
  RocketOutlined,
  FileTextOutlined,
  ExperimentOutlined,
  CalculatorOutlined,
  DatabaseOutlined,
  ClockCircleOutlined,
  ArrowRightOutlined,
  ExclamationCircleOutlined,
  EditOutlined,
  ThunderboltOutlined,
  SafetyOutlined,
  BarChartOutlined
} from '@ant-design/icons';
import { useRouter } from 'next/navigation';

interface DataQualityMetrics {
  overallCompleteness: number;
  moduleHealth: {
    registry: { status: 'complete' | 'incomplete' | 'missing'; score: number; issues: string[] };
    lca: { status: 'complete' | 'incomplete' | 'missing'; score: number; issues: string[] };
    dataValidation: { status: 'complete' | 'incomplete' | 'missing'; score: number; issues: string[] };
    diagnostics: { status: 'complete' | 'incomplete' | 'missing'; score: number; issues: string[] };
  };
  missingParameters: string[];
  validationErrors: number;
  dataFreshness: {
    lastUpdated: string;
    isStale: boolean;
  };
  eligibilityStatus: 'eligible' | 'ineligible' | 'unknown';
  ineligibilityReasons: Array<{
    criterion: string;
    issue: string;
    currentValue?: string;
    requiredValue?: string;
    suggestion?: string;
  }>;
  criticalIssues: Array<{
    severity: 'high' | 'medium' | 'low';
    module: string;
    message: string;
    action: string;
  }>;
}

import { getProjectId, getSubProjectId } from '@/app/utils/localStorage';

const DataQualityDashboard: React.FC = () => {
  const router = useRouter();
  const [metrics, setMetrics] = useState<DataQualityMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [showIneligibilityModal, setShowIneligibilityModal] = useState(false);
  const [showMissingParamsModal, setShowMissingParamsModal] = useState(false);

  // Check if we should even show the dashboard
  const projectId = typeof window !== 'undefined' ? getProjectId() : null;
  const verifiedRegistry = typeof window !== 'undefined' ? localStorage.getItem('verifiedRegistry') : null;

  if (!projectId || !verifiedRegistry) {
    return (
      <Alert
        message="No project selected"
        description="Select a project in Project Setup to view data quality metrics."
        type="info"
        showIcon
        icon={<InfoCircleOutlined />}
        style={{ borderRadius: 12, margin: '16px 0' }}
      />
    );
  }

  const loadDataQualityMetrics = () => {
    setLoading(true);
    
    try {
      // Gather data from various sources
      const registry = localStorage.getItem('selectedRegistry') || localStorage.getItem('verifiedRegistry');
      const methodology = localStorage.getItem('selectedMethodology');
      const projectId = getProjectId();
      const subprojectId = getSubProjectId();
      
      // Check LCA data
      const lcaKey = `lca_emissions_${subprojectId}_${methodology}`;
      const lcaData = localStorage.getItem(lcaKey);
      const lcaEntries = lcaData ? JSON.parse(lcaData) : [];
      
      // Check live intelligent params
      const liveParams = localStorage.getItem('liveIntelligentParams');
      const validationData = liveParams ? JSON.parse(liveParams) : { rows: [] };
      
      // Check diagnostics/calculations - try multiple sources
      let diagnosticsData = null;
      
      // Try calculationResults first
      const calculationResults = localStorage.getItem('calculationResults');
      if (calculationResults) {
        try {
          diagnosticsData = JSON.parse(calculationResults);
        } catch (e) {
          console.warn('Failed to parse calculationResults');
        }
      }
      
      // Try diagnostic_results as fallback
      if (!diagnosticsData) {
        const diagnosticResults = localStorage.getItem('diagnostic_results');
        if (diagnosticResults) {
          try {
            diagnosticsData = JSON.parse(diagnosticResults);
          } catch (e) {
            console.warn('Failed to parse diagnostic_results');
          }
        }
      }
      
      // Also check for any methodology-specific diagnostic data
      if (!diagnosticsData && methodology) {
        const methodologyDiagnostics = localStorage.getItem(`diagnostics_${methodology}`);
        if (methodologyDiagnostics) {
          try {
            diagnosticsData = JSON.parse(methodologyDiagnostics);
          } catch (e) {
            console.warn('Failed to parse methodology diagnostics');
          }
        }
      }
      
      // Build metrics
      const registryHealth = {
        status: (registry && methodology && projectId && subprojectId) ? 'complete' : 'incomplete',
        score: (registry && methodology && projectId && subprojectId) ? 100 : 50,
        issues: [] as string[]
      };
      
      if (!registry || !methodology) registryHealth.issues.push('Registry or methodology not selected');
      if (!projectId || !subprojectId) registryHealth.issues.push('Project or subproject not selected');
      
      const lcaHealth = {
        status: lcaEntries.length > 0 ? 'complete' : 'incomplete',
        score: lcaEntries.length > 0 ? 100 : 0,
        issues: lcaEntries.length === 0 ? ['No LCA emission entries added'] : []
      };
      
      const validationHealth = {
        status: validationData.rows && validationData.rows.length > 0 ? 'complete' : 'incomplete',
        score: validationData.rows && validationData.rows.length > 0 ? 100 : 0,
        issues: !validationData.rows || validationData.rows.length === 0 ? ['No parameters in data validation'] : []
      };
      
      const diagnosticsHealth = {
        status: diagnosticsData ? 'complete' : 'incomplete',
        score: diagnosticsData ? 100 : 0,
        issues: !diagnosticsData ? ['Diagnostics not run yet'] : []
      };
      
      // Calculate overall completeness
      const totalScore = registryHealth.score + lcaHealth.score + validationHealth.score + diagnosticsHealth.score;
      const overallCompleteness = Math.round(totalScore / 4);
      
      // Find missing parameters
      const missingParams: string[] = [];
      if (!registry) missingParams.push('Registry');
      if (!methodology) missingParams.push('Methodology');
      if (lcaEntries.length === 0) missingParams.push('LCA Emissions');
      if (!validationData.rows || validationData.rows.length === 0) missingParams.push('Data Validation Parameters');
      
      // Count validation errors (check for actual errors in data)
      let validationErrors = 0;
      if (validationData.rows) {
        validationErrors = validationData.rows.filter((r: any) => 
          r.validation_error || r.error || r.status === 'error'
        ).length;
      }
      
      // Data freshness
      const lastUpdatedStr = diagnosticsData?.timestamp || 
                            diagnosticsData?.lastUpdated || 
                            validationData.lastUpdated || 
                            new Date().toISOString();
      const lastUpdated = new Date(lastUpdatedStr);
      const isStale = (new Date().getTime() - lastUpdated.getTime()) > 24 * 60 * 60 * 1000; // 24 hours
      
      // Eligibility status - check multiple possible structures
      let eligibilityStatus: 'eligible' | 'ineligible' | 'unknown' = 'unknown';
      
      if (diagnosticsData) {
        // Check for direct eligibility field
        if (diagnosticsData.eligibility !== undefined) {
          eligibilityStatus = diagnosticsData.eligibility ? 'eligible' : 'ineligible';
        }
        // Check for isEligible field
        else if (diagnosticsData.isEligible !== undefined) {
          eligibilityStatus = diagnosticsData.isEligible ? 'eligible' : 'ineligible';
        }
        // Check for eligible field
        else if (diagnosticsData.eligible !== undefined) {
          eligibilityStatus = diagnosticsData.eligible ? 'eligible' : 'ineligible';
        }
        // Check for project_eligible field
        else if (diagnosticsData.project_eligible !== undefined) {
          eligibilityStatus = diagnosticsData.project_eligible ? 'eligible' : 'ineligible';
        }
        // Check for status field
        else if (diagnosticsData.status) {
          const status = diagnosticsData.status.toLowerCase();
          if (status.includes('eligible') && !status.includes('not') && !status.includes('in')) {
            eligibilityStatus = 'eligible';
          } else if (status.includes('ineligible') || status.includes('not eligible')) {
            eligibilityStatus = 'ineligible';
          }
        }
        // Check for net CO2 removal (negative means ineligible)
        else if (diagnosticsData.net_co2_removal !== undefined || diagnosticsData.netCO2Removal !== undefined) {
          const netRemoval = diagnosticsData.net_co2_removal || diagnosticsData.netCO2Removal;
          eligibilityStatus = netRemoval > 0 ? 'eligible' : 'ineligible';
        }
        // Check for issuable CORCs (negative means ineligible)
        else if (diagnosticsData.issuable_corcs !== undefined || diagnosticsData.issuableCORCs !== undefined) {
          const issuable = diagnosticsData.issuable_corcs || diagnosticsData.issuableCORCs;
          eligibilityStatus = issuable > 0 ? 'eligible' : 'ineligible';
        }
      }
      
      console.log('🔍 Dashboard: Diagnostics data:', diagnosticsData);
      console.log('🔍 Dashboard: Detected eligibility:', eligibilityStatus);

      // Determine ineligibility reasons
      const ineligibilityReasons: Array<{
        criterion: string;
        issue: string;
        currentValue?: string;
        requiredValue?: string;
        suggestion?: string;
      }> = [];

      if (eligibilityStatus === 'ineligible' && diagnosticsData) {
        // Check for negative net CO2 removal
        const netRemoval = diagnosticsData.net_co2_removal || diagnosticsData.netCO2Removal || diagnosticsData.CORCs_net_removal;
        if (netRemoval !== undefined && netRemoval < 0) {
          ineligibilityReasons.push({
            criterion: 'Net CO2 Removal',
            issue: 'Net CO2 removal is negative',
            currentValue: `${netRemoval.toFixed(2)} tCO2`,
            requiredValue: '≥ 0 tCO2',
            suggestion: 'Increase stored CO2 or reduce project emissions to achieve positive net removal'
          });
        }

        // Check for negative issuable CORCs
        const issuable = diagnosticsData.issuable_corcs || diagnosticsData.issuableCORCs || diagnosticsData.CORCs_issuable;
        if (issuable !== undefined && issuable < 0) {
          ineligibilityReasons.push({
            criterion: 'Issuable CORCs',
            issue: 'Issuable carbon credits are negative',
            currentValue: `${issuable.toFixed(2)} CORCs`,
            requiredValue: '≥ 0 CORCs',
            suggestion: 'Review buffer pool deductions and ensure net removal is sufficient'
          });
        }

        // Check for insufficient stored CO2
        const stored = diagnosticsData.C_stored || diagnosticsData.co2_stored;
        if (stored !== undefined && stored <= 0) {
          ineligibilityReasons.push({
            criterion: 'Stored CO2',
            issue: 'No CO2 has been permanently stored',
            currentValue: `${stored.toFixed(2)} tCO2`,
            requiredValue: '> 0 tCO2',
            suggestion: 'Verify CO2 injection and storage data to ensure positive storage'
          });
        }

        // Check removal efficiency (for Isometric)
        const efficiency = diagnosticsData.removal_efficiency;
        if (efficiency !== undefined && efficiency < 70) {
          ineligibilityReasons.push({
            criterion: 'Removal Efficiency',
            issue: 'CO2 removal efficiency is below minimum threshold',
            currentValue: `${efficiency.toFixed(1)}%`,
            requiredValue: '≥ 70%',
            suggestion: 'Optimize capture process or review calculation methodology'
          });
        }

        // Check for high project emissions
        const projectEmissions = diagnosticsData.E_project || diagnosticsData.total_emissions;
        const injected = diagnosticsData.C_injected || diagnosticsData.co2_removed;
        if (projectEmissions && injected && projectEmissions > injected * 0.5) {
          ineligibilityReasons.push({
            criterion: 'Project Emissions',
            issue: 'Project emissions are too high relative to CO2 removed',
            currentValue: `${projectEmissions.toFixed(2)} tCO2e`,
            requiredValue: `< ${(injected * 0.5).toFixed(2)} tCO2e (50% of captured)`,
            suggestion: 'Reduce energy consumption, switch to renewable energy, or optimize operations'
          });
        }

        // If no specific reasons found but still ineligible
        if (ineligibilityReasons.length === 0) {
          ineligibilityReasons.push({
            criterion: 'General Requirements',
            issue: 'Project does not meet one or more eligibility criteria',
            suggestion: 'Review all project parameters and methodology requirements in the diagnostics table'
          });
        }
      }
      
      
      // Critical issues
      const criticalIssues: Array<{
        severity: 'high' | 'medium' | 'low';
        module: string;
        message: string;
        action: string;
      }> = [];
      
      if (!registry || !methodology) {
        criticalIssues.push({
          severity: 'high',
          module: 'Registry Selection',
          message: 'Registry or methodology not configured',
          action: 'Go to Registry Selection'
        });
      }
      
      if (lcaEntries.length === 0 && methodology) {
        criticalIssues.push({
          severity: 'medium',
          module: 'LCA',
          message: 'No LCA emission entries',
          action: 'Add LCA Emissions'
        });
      }
      
      if (!validationData.rows || validationData.rows.length === 0) {
        criticalIssues.push({
          severity: 'high',
          module: 'Data Validation',
          message: 'No parameters configured for validation',
          action: 'Configure Parameters'
        });
      }
      
      if (isStale) {
        criticalIssues.push({
          severity: 'low',
          module: 'Data Freshness',
          message: 'Data has not been updated in 24+ hours',
          action: 'Refresh Data'
        });
      }
      
      setMetrics({
        overallCompleteness,
        moduleHealth: {
          registry: registryHealth as any,
          lca: lcaHealth as any,
          dataValidation: validationHealth as any,
          diagnostics: diagnosticsHealth as any
        },
        missingParameters: missingParams,
        validationErrors,
        dataFreshness: {
          lastUpdated: lastUpdatedStr,
          isStale
        },
        eligibilityStatus,
        ineligibilityReasons,
        criticalIssues
      });
      
      setLastRefresh(new Date());
    } catch (error) {
      console.error('Error loading data quality metrics:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDataQualityMetrics();
    
    // Auto-refresh every 30 seconds
    const interval = setInterval(() => {
      loadDataQualityMetrics();
    }, 30000);
    
    // Listen for localStorage changes (for when diagnostics are calculated)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key && (
        e.key === 'calculationResults' || 
        e.key === 'diagnostic_results' ||
        e.key === 'liveIntelligentParams' ||
        e.key?.startsWith('diagnostics_') ||
        e.key?.startsWith('lca_emissions_')
      )) {
        console.log('🔄 Dashboard: Storage changed, refreshing metrics');
        loadDataQualityMetrics();
      }
    };
    
    window.addEventListener('storage', handleStorageChange);
    
    // Also listen for custom events (if diagnostics dispatches one)
    const handleCustomRefresh = () => {
      console.log('🔄 Dashboard: Custom refresh event received');
      loadDataQualityMetrics();
    };
    
    window.addEventListener('diagnosticsUpdated', handleCustomRefresh);
    window.addEventListener('dataValidationUpdated', handleCustomRefresh);
    
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('diagnosticsUpdated', handleCustomRefresh);
      window.removeEventListener('dataValidationUpdated', handleCustomRefresh);
    };
  }, []);

  const getHealthColor = (status: string) => {
    if (status === 'complete') return '#10b981'; // Success Green
    if (status === 'incomplete') return '#f59e0b'; // Warning Orange
    return '#ef4444'; // Error Red
  };

  const getHealthIcon = (status: string) => {
    if (status === 'complete') return <CheckCircleOutlined style={{ color: '#10b981' }} />;
    if (status === 'incomplete') return <WarningOutlined style={{ color: '#f59e0b' }} />;
    return <CloseCircleOutlined style={{ color: '#ef4444' }} />;
  };

  const getSeverityColor = (severity: string) => {
    if (severity === 'high') return 'error';
    if (severity === 'medium') return 'warning';
    return 'default';
  };

  const handleQuickAction = (module: string) => {
    if (module === 'Registry Selection') router.push('/process');
    else if (module === 'LCA') router.push('/process');
    else if (module === 'Data Validation') router.push('/process');
    else if (module === 'Data Freshness') loadDataQualityMetrics();
  };

  if (loading || !metrics) {
    return (
      <Card style={{ borderRadius: 20, border: 'none', boxShadow: '0 8px 32px rgba(0,0,0,0.05)' }}>
        <div style={{ textAlign: 'center', padding: '60px 20px' }}>
          <SyncOutlined spin style={{ fontSize: 36, color: '#FF7A1A', marginBottom: 20 }} />
          <div style={{ fontSize: 15, fontWeight: 600, color: '#64748b' }}>Orchestrating quality metrics...</div>
        </div>
      </Card>
    );
  }

  return (
    <div style={{ marginBottom: 24 }}>
      {/* Header with Overall Score - PREMIUM REDESIGN */}
      <Card
        style={{
          borderRadius: 24,
          background: 'rgba(255, 255, 255, 0.9)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 122, 26, 0.15)',
          boxShadow: '0 20px 50px rgba(31, 38, 135, 0.08)',
          marginBottom: 24,
          overflow: 'hidden',
          position: 'relative'
        }}
        styles={{ body: { padding: '28px' } }}
      >
        {/* Decorative Background Glow */}
        <div style={{
          position: 'absolute',
          top: -40,
          right: -40,
          width: 250,
          height: 250,
          background: 'radial-gradient(circle, rgba(255, 122, 26, 0.08) 0%, transparent 70%)',
          borderRadius: '50%',
          pointerEvents: 'none'
        }} />
        
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 24, position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            <div style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9A4D 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 12px 24px rgba(255, 122, 26, 0.3)',
              transform: 'rotate(-2deg)'
            }}>
              <DatabaseOutlined style={{ fontSize: 36, color: '#fff' }} />
            </div>
            <div>
              <h2 style={{ 
                margin: 0, 
                fontSize: '28px', 
                fontWeight: 900, 
                color: '#0f172a',
                letterSpacing: '-1px',
                fontFamily: "'Plus Jakarta Sans', sans-serif"
              }}>
                Data Quality & Completeness
              </h2>
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: 8, 
                marginTop: 8,
                padding: '6px 14px',
                background: 'rgba(255, 122, 26, 0.08)',
                borderRadius: 20,
                width: 'fit-content',
                border: '1px solid rgba(255, 122, 26, 0.1)'
              }}>
                <ClockCircleOutlined style={{ fontSize: 13, color: '#FF7A1A' }} />
                <span style={{ fontSize: 12, color: '#FF7A1A', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Live updated: {lastRefresh.toLocaleTimeString()}
                </span>
              </div>
            </div>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: 40 }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ 
                fontSize: 12, 
                color: '#64748b', 
                fontWeight: 800, 
                textTransform: 'uppercase', 
                letterSpacing: '1.2px', 
                marginBottom: 10 
              }}>
                Overall Completeness
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                <Progress
                  type="circle"
                  percent={metrics.overallCompleteness}
                  size={80}
                  strokeColor={{
                    '0%': metrics.overallCompleteness >= 75 ? '#10b981' : metrics.overallCompleteness >= 50 ? '#FF7A1A' : '#ef4444',
                    '100%': metrics.overallCompleteness >= 75 ? '#059669' : metrics.overallCompleteness >= 50 ? '#FF9A4D' : '#dc2626',
                  }}
                  format={(percent) => (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <span style={{ fontSize: 20, fontWeight: 900, color: '#0f172a', letterSpacing: '-0.5px' }}>{percent}%</span>
                    </div>
                  )}
                />
                <Button
                  type="primary"
                  icon={<SyncOutlined />}
                  onClick={loadDataQualityMetrics}
                  style={{ 
                    borderRadius: 14,
                    height: 48,
                    padding: '0 24px',
                    fontWeight: 800,
                    background: '#0f172a',
                    border: 'none',
                    boxShadow: '0 8px 16px rgba(15, 23, 42, 0.2)',
                    fontSize: '15px'
                  }}
                >
                  Refresh
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Critical Issues Alert - ENHANCED STYLE */}
      {metrics.criticalIssues.length > 0 && (
        <div style={{
          marginBottom: 20,
          background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
          borderRadius: 20,
          border: '1px solid #fde68a',
          padding: '20px',
          boxShadow: '0 4px 12px rgba(251, 191, 36, 0.1)',
          display: 'flex',
          gap: 16
        }}>
          <div style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: '#f59e0b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <WarningOutlined style={{ fontSize: 22, color: '#fff' }} />
          </div>
          <div style={{ flex: 1 }}>
            <h4 style={{ margin: '0 0 12px 0', fontSize: '16px', fontWeight: 800, color: '#92400e' }}>
              {metrics.criticalIssues.filter(i => i.severity === 'high').length} Critical Issues Found
            </h4>
            <div style={{ display: 'grid', gap: 10 }}>
              {metrics.criticalIssues.slice(0, 3).map((issue, index) => (
                <div key={index} style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  background: 'rgba(255, 255, 255, 0.5)',
                  padding: '10px 16px',
                  borderRadius: 12,
                  border: '1px solid rgba(245, 158, 11, 0.2)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Tag color={getSeverityColor(issue.severity)} style={{ 
                      margin: 0, 
                      fontWeight: 800, 
                      borderRadius: 6,
                      fontSize: '10px',
                      padding: '2px 8px'
                    }}>
                      {issue.severity.toUpperCase()}
                    </Tag>
                    <span style={{ fontWeight: 800, color: '#1e293b', fontSize: '13px' }}>{issue.module}:</span>
                    <span style={{ color: '#475569', fontSize: '13px', fontWeight: 500 }}>{issue.message}</span>
                  </div>
                  <Button
                    size="small"
                    type="link"
                    icon={<ArrowRightOutlined />}
                    onClick={() => handleQuickAction(issue.module)}
                    style={{ fontWeight: 700, color: '#d97706', padding: 0 }}
                  >
                    {issue.action}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Module Health Cards - MODERN GRID */}
      <Row gutter={[20, 20]}>
        {[
          { key: 'registry', title: 'Registry Selection', icon: <FileTextOutlined />, color: '#3b82f6' },
          { key: 'lca', title: 'LCA Emissions', icon: <CalculatorOutlined />, color: '#10b981' },
          { key: 'dataValidation', title: 'Data Validation', icon: <ExperimentOutlined />, color: '#f59e0b' },
          { key: 'diagnostics', title: 'Diagnostics', icon: <RocketOutlined />, color: '#8b5cf6' }
        ].map((module) => {
          const health = metrics.moduleHealth[module.key as keyof typeof metrics.moduleHealth];
          const color = getHealthColor(health.status);
          
          return (
            <Col xs={24} sm={12} lg={6} key={module.key}>
              <Card
                hoverable
                style={{
                  borderRadius: 20,
                  border: `1.5px solid ${color}20`,
                  background: '#ffffff',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.03)',
                  transition: 'all 0.3s ease'
                }}
                styles={{ body: { padding: '20px' } }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                  <div style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: `${color}10`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: color,
                    border: `1px solid ${color}20`
                  }}>
                    {React.cloneElement(module.icon as React.ReactElement<any>, { style: { fontSize: 22 } })}
                  </div>
                  <div style={{ 
                    background: `${color}15`, 
                    padding: '4px 8px', 
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}>
                    {getHealthIcon(health.status)}
                    <span style={{ fontSize: '10px', fontWeight: 900, color: color, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      {health.status}
                    </span>
                  </div>
                </div>
                
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#1e293b', marginBottom: 12, fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
                  {module.title}
                </div>
                
                <div style={{ marginBottom: 12 }}>
                  <Progress
                    percent={health.score}
                    strokeColor={{
                      '0%': color,
                      '100%': color === '#10b981' ? '#059669' : color === '#f59e0b' ? '#d97706' : '#dc2626',
                    }}
                    showInfo={false}
                    size={['100%', 8]}
                    style={{ marginBottom: 4 }}
                  />
                </div>
                
                <div style={{ 
                  fontSize: '11px', 
                  color: '#64748b', 
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                  <InfoCircleOutlined style={{ fontSize: 12, opacity: 0.7 }} />
                  {health.issues.length > 0 ? health.issues[0] : 'Configuration verified'}
                </div>
              </Card>
            </Col>
          );
        })}
      </Row>

      {/* Additional Metrics - CLEAN DASHBOARD SECTION */}
      <Card
        style={{
          marginTop: 20,
          borderRadius: 20,
          border: '1px solid rgba(0,0,0,0.04)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.04)',
          background: '#ffffff'
        }}
        styles={{ body: { padding: '24px' } }}
      >
        <Row gutter={[32, 24]} align="middle">
          <Col xs={24} sm={8}>
            <div style={{
              padding: '16px',
              borderRadius: 16,
              background: metrics.eligibilityStatus === 'eligible' ? 'rgba(16, 185, 129, 0.05)' : metrics.eligibilityStatus === 'ineligible' ? 'rgba(239, 68, 68, 0.05)' : '#f8fafc',
              border: `1.5px solid ${metrics.eligibilityStatus === 'eligible' ? '#10b98120' : metrics.eligibilityStatus === 'ineligible' ? '#ef444420' : '#e2e8f0'}`,
              height: '100%'
            }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 12 }}>
                Eligibility Status
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Statistic
                  value={
                    metrics.eligibilityStatus === 'eligible' ? 'Eligible' :
                    metrics.eligibilityStatus === 'ineligible' ? 'Ineligible' : 'Unknown'
                  }
                  prefix={
                    metrics.eligibilityStatus === 'eligible' ? <CheckCircleOutlined style={{ color: '#10b981', fontSize: 20 }} /> :
                    metrics.eligibilityStatus === 'ineligible' ? <CloseCircleOutlined style={{ color: '#ef4444', fontSize: 20 }} /> :
                    <InfoCircleOutlined style={{ color: '#64748b', fontSize: 20 }} />
                  }
                  valueStyle={{
                    fontSize: '20px',
                    fontWeight: 900,
                    color:
                      metrics.eligibilityStatus === 'eligible' ? '#10b981' :
                      metrics.eligibilityStatus === 'ineligible' ? '#ef4444' : '#64748b',
                    letterSpacing: '-0.5px'
                  }}
                />
                {metrics.eligibilityStatus === 'ineligible' && (
                  <Button
                    size="small"
                    danger
                    type="primary"
                    icon={<ExclamationCircleOutlined />}
                    onClick={() => setShowIneligibilityModal(true)}
                    style={{ borderRadius: 8, fontWeight: 800, height: 32, fontSize: '11px', boxShadow: '0 4px 12px rgba(239, 68, 68, 0.2)' }}
                  >
                    Details
                  </Button>
                )}
              </div>
            </div>
          </Col>
          
          <Col xs={24} sm={8}>
            <div style={{
              padding: '16px',
              borderRadius: 16,
              background: metrics.missingParameters.length > 0 ? 'rgba(245, 158, 11, 0.05)' : 'rgba(16, 185, 129, 0.05)',
              border: `1.5px solid ${metrics.missingParameters.length > 0 ? '#f59e0b20' : '#10b98120'}`,
              height: '100%'
            }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 12 }}>
                Missing Parameters
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Statistic
                  value={metrics.missingParameters.length}
                  prefix={metrics.missingParameters.length > 0 ? <WarningOutlined style={{ color: '#f59e0b' }} /> : <CheckCircleOutlined style={{ color: '#10b981' }} />}
                  valueStyle={{
                    fontSize: '20px',
                    fontWeight: 900,
                    color: metrics.missingParameters.length > 0 ? '#f59e0b' : '#10b981',
                    letterSpacing: '-0.5px'
                  }}
                  suffix={<span style={{ fontSize: '12px', fontWeight: 700, marginLeft: 4 }}>parameters</span>}
                />
                {metrics.missingParameters.length > 0 && (
                  <Button
                    size="small"
                    type="primary"
                    icon={<ThunderboltOutlined />}
                    onClick={() => setShowMissingParamsModal(true)}
                    style={{ 
                      borderRadius: 8, 
                      fontWeight: 800, 
                      height: 32, 
                      fontSize: '11px',
                      background: '#f59e0b',
                      border: 'none',
                      boxShadow: '0 4px 12px rgba(245, 158, 11, 0.2)'
                    }}
                  >
                    View
                  </Button>
                )}
              </div>
            </div>
          </Col>
          
          <Col xs={24} sm={8}>
            <div style={{
              padding: '16px',
              borderRadius: 16,
              background: metrics.dataFreshness.isStale ? 'rgba(239, 68, 68, 0.05)' : 'rgba(59, 130, 246, 0.05)',
              border: `1.5px solid ${metrics.dataFreshness.isStale ? '#ef444420' : '#3b82f620'}`,
              height: '100%'
            }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 12 }}>
                Data Integrity
              </div>
              <Statistic
                value={metrics.dataFreshness.isStale ? 'Stale' : 'Verified'}
                prefix={
                  metrics.dataFreshness.isStale ?
                    <ClockCircleOutlined style={{ color: '#ef4444' }} /> :
                    <SafetyOutlined style={{ color: '#3b82f6' }} />
                }
                valueStyle={{
                  fontSize: '20px',
                  fontWeight: 900,
                  color: metrics.dataFreshness.isStale ? '#ef4444' : '#3b82f6',
                  letterSpacing: '-0.5px'
                }}
              />
            </div>
          </Col>
        </Row>
      </Card>

      {/* Ineligibility Reasons Modal - REDESIGNED */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: '#ef4444',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <CloseCircleOutlined style={{ fontSize: 20, color: '#fff' }} />
            </div>
            <span style={{ fontSize: '20px', fontWeight: 900, color: '#1e293b', letterSpacing: '-0.5px' }}>
              Eligibility Audit Results
            </span>
          </div>
        }
        open={showIneligibilityModal}
        onCancel={() => setShowIneligibilityModal(false)}
        footer={[
          <Button key="close" onClick={() => setShowIneligibilityModal(false)} style={{ borderRadius: 10, fontWeight: 700 }}>
            Dismiss
          </Button>,
          <Button
            key="review"
            type="primary"
            onClick={() => {
              setShowIneligibilityModal(false);
              const diagnosticsElement = document.querySelector('[class*="diagnostics"]');
              if (diagnosticsElement) {
                diagnosticsElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }}
            style={{ borderRadius: 10, fontWeight: 700, background: '#0f172a', border: 'none' }}
          >
            Go to Diagnostics
          </Button>
        ]}
        width={720}
        centered
        styles={{ body: { padding: '24px' } }}
      >
        <Alert
          message="Project Non-Compliance Detected"
          description="The current parameters do not satisfy the selected methodology requirements. Review the failing criteria below."
          type="error"
          showIcon
          style={{ marginBottom: 24, borderRadius: 16, fontWeight: 600 }}
        />

        <List
          dataSource={metrics?.ineligibilityReasons || []}
          renderItem={(reason, index) => (
            <List.Item
              style={{
                padding: '20px',
                background: '#ffffff',
                borderRadius: 16,
                marginBottom: 12,
                border: '1px solid #f1f5f9',
                boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
                display: 'block'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  background: 'rgba(239, 68, 68, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  marginTop: 2
                }}>
                  <CloseCircleOutlined style={{ color: '#ef4444', fontSize: 16 }} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '16px', fontWeight: 800, color: '#1e293b', marginBottom: 4 }}>
                    {reason.criterion}
                  </div>
                  <div style={{ fontSize: '14px', color: '#64748b', fontWeight: 500, marginBottom: 16 }}>
                    {reason.issue}
                  </div>
                  
                  {(reason.currentValue || reason.requiredValue) && (
                    <div style={{
                      display: 'flex',
                      gap: 12,
                      marginBottom: 16,
                      padding: '12px',
                      background: '#f8fafc',
                      borderRadius: 12,
                      border: '1px solid #e2e8f0'
                    }}>
                      {reason.currentValue && (
                        <div style={{ flex: 1 }}>
                          <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            Detected Value
                          </span>
                          <div style={{ fontSize: '15px', color: '#ef4444', fontWeight: 900, marginTop: 2 }}>
                            {reason.currentValue}
                          </div>
                        </div>
                      )}
                      <div style={{ width: '1px', background: '#e2e8f0' }} />
                      {reason.requiredValue && (
                        <div style={{ flex: 1 }}>
                          <span style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            Required Minimum
                          </span>
                          <div style={{ fontSize: '15px', color: '#10b981', fontWeight: 900, marginTop: 2 }}>
                            {reason.requiredValue}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  
                  {reason.suggestion && (
                    <div style={{
                      padding: '12px 16px',
                      background: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)',
                      borderRadius: 12,
                      border: '1px solid #bae6fd',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10
                    }}>
                      <ThunderboltOutlined style={{ color: '#0369a1', fontSize: 16 }} />
                      <span style={{ fontSize: '13px', color: '#0369a1', fontWeight: 600 }}>
                        {reason.suggestion}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </List.Item>
          )}
        />
      </Modal>

      {/* Missing Parameters Modal - REDESIGNED */}
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <WarningOutlined style={{ fontSize: 20, color: '#fff' }} />
            </div>
            <span style={{ fontSize: '20px', fontWeight: 900, color: '#1e293b', letterSpacing: '-0.5px' }}>
              Pending Requirements
            </span>
          </div>
        }
        open={showMissingParamsModal}
        onCancel={() => setShowMissingParamsModal(false)}
        footer={[
          <Button key="close" onClick={() => setShowMissingParamsModal(false)} style={{ borderRadius: 10, fontWeight: 700 }}>
            Close
          </Button>
        ]}
        width={640}
        centered
        styles={{ body: { padding: '24px' } }}
      >
        <Alert
          message="Action Required: Missing Data Components"
          description="The following components are missing. Completing them will enable full credit issuance capability."
          type="warning"
          showIcon
          style={{ marginBottom: 24, borderRadius: 16, fontWeight: 600 }}
        />

        <List
          dataSource={metrics?.missingParameters || []}
          renderItem={(param, index) => {
            const getParamAction = (paramName: string) => {
              if (paramName === 'Registry' || paramName === 'Methodology') {
                return {
                  label: 'Configure Setup',
                  icon: <CheckCircleOutlined />,
                  action: () => {
                    setShowMissingParamsModal(false);
                    router.push('/process');
                  }
                };
              } else if (paramName === 'LCA Emissions') {
                return {
                  label: 'Calculate LCA',
                  icon: <BarChartOutlined />,
                  action: () => {
                    setShowMissingParamsModal(false);
                    router.push('/process');
                  }
                };
              } else if (paramName === 'Data Validation Parameters') {
                return {
                  label: 'Sync Parameters',
                  icon: <SyncOutlined />,
                  action: () => {
                    setShowMissingParamsModal(false);
                    router.push('/process');
                  }
                };
              } else {
                return {
                  label: 'Fix Now',
                  icon: <ArrowRightOutlined />,
                  action: () => {
                    setShowMissingParamsModal(false);
                  }
                };
              }
            };

            const paramAction = getParamAction(param);

            return (
              <List.Item
                style={{
                  padding: '16px 20px',
                  background: '#ffffff',
                  borderRadius: 16,
                  marginBottom: 10,
                  border: '1px solid #f1f5f9',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.01)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <div style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: 'rgba(245, 158, 11, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <ExclamationCircleOutlined style={{ color: '#f59e0b', fontSize: 18 }} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '15px', color: '#1e293b', marginBottom: 2 }}>
                      {param}
                    </div>
                    <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 500 }}>
                      Requirement for {verifiedRegistry || 'standard'} compliance
                    </div>
                  </div>
                </div>
                <Button
                  type="primary"
                  size="small"
                  icon={paramAction.icon}
                  onClick={paramAction.action}
                  style={{ 
                    borderRadius: 8, 
                    fontWeight: 700, 
                    background: '#0f172a',
                    border: 'none',
                    padding: '0 16px',
                    height: 32
                  }}
                >
                  {paramAction.label}
                </Button>
              </List.Item>
            );
          }}
        />
      </Modal>
    </div>
  );
};

export default DataQualityDashboard;
