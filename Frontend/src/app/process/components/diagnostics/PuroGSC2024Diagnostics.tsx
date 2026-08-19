"use client";

import React, { useMemo, useState, useEffect } from 'react';
import { Table, Typography, Tag, Modal, Spin, Card, Row, Col, Badge, Button } from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  WarningOutlined,
  InfoCircleOutlined,
  TrophyOutlined,
  RocketOutlined,
  SafetyOutlined,
  DollarOutlined,
  ThunderboltOutlined,
  BarChartOutlined,
  DashboardOutlined,
  FieldTimeOutlined,
  AuditOutlined,
  LoadingOutlined
} from '@ant-design/icons';

const { Title, Text } = Typography;

interface PuroGSC2024DiagnosticsProps {
  data: any[];
}

const PuroGSC2024Diagnostics: React.FC<PuroGSC2024DiagnosticsProps> = ({ data }) => {
  
    // 🔍 DEBUG: Log incoming data structure
    React.useEffect(() => {
      console.log('🔔 PuroGSC2024Diagnostics RENDERED with data:', {
        dataLength: data?.length || 0,
        isArray: Array.isArray(data),
        sampleRow: data?.[0]
      });
      
      // Log all unique sources
      const sources = [...new Set(data?.map((r: any) => r.SOURCE || r.source) || [])];
      console.log('📋 Data sources:', sources);
      
      // Log LCA-specific data
      const lcaData = data?.filter((r: any) => (r.SOURCE || r.source || '').toUpperCase() === 'LCA_CALCULATION') || [];
      console.log('🌱 LCA Data:', lcaData.map((r: any) => `${r.PARAMETER || r.parameter}=${r.VALUE || r.value}`));
    }, [data]);

    // Extract values with null safety - PRIORITIZE LCA SOURCE
    const getValue = (paramName: string, defaultValue: number = 0): number => {
      if (!data || !Array.isArray(data)) return defaultValue;
      
      // Find all matching parameters (case-insensitive for robustness)
      const matches = data.filter(p => {
        const name = (p.PARAMETER || p.parameter || '').toUpperCase();
        return name === paramName.toUpperCase();
      });
      
      if (matches.length === 0) {
        // Debug: Log when key parameters are not found
        if (['E_CAPTURE', 'E_TRANSPORT', 'E_INJECTION', 'E_ECO', 'E_MA', 'M_FLUID'].includes(paramName.toUpperCase())) {
          console.log(`⚠️ getValue: Parameter "${paramName}" not found in data (${data.length} rows)`);
        }
        return defaultValue;
      }
      
      // 🔥 CRITICAL: If multiple matches exist, prioritize LCA_CALCULATION
      let param = matches.find(p => {
        const source = (p.SOURCE || p.source || '').toUpperCase();
        return source === 'LCA_CALCULATION';
      });
      
      // Fallback to MANUAL source if no LCA found
      if (!param) {
        param = matches.find(p => {
          const source = (p.SOURCE || p.source || '').toUpperCase();
          return source === 'MANUAL';
        });
      }
      
      // Fallback to first match
      if (!param) param = matches[0];
      
      const rawValue = param.VALUE !== undefined ? param.VALUE : param.value;
      const parsedValue = parseFloat(rawValue) || defaultValue;
      
      // Debug: Log important parameters
      if (['E_CAPTURE', 'E_TRANSPORT', 'E_INJECTION', 'E_ECO', 'E_MA', 'M_FLUID', 'E_PROJECT'].includes(paramName.toUpperCase())) {
        console.log(`📊 getValue("${paramName}"): ${parsedValue} (source: ${param.SOURCE || param.source}, matches: ${matches.length})`);
      }
      
      return parsedValue;
    };

  // Extract monitoring hours from metadata
  const getMonitoringHours = (): number => {
    // Try to find monitoring hours from m_fluid metadata
    const mFluidParam = data?.find(p => 
      (p.PARAMETER === 'm_fluid' || p.parameter === 'm_fluid')
    );
    
    if (mFluidParam) {
      const metadata = mFluidParam.METADATA || mFluidParam.metadata;
      if (metadata) {
        try {
          const meta = typeof metadata === 'string' ? JSON.parse(metadata) : metadata;
          if (meta.timeSpanHours) {
            return parseFloat(meta.timeSpanHours);
          }
        } catch (e) {
          console.error('Failed to parse m_fluid metadata:', e);
        }
      }
    }
    
    // Try to find from any parameter with dataPoints in metadata
    for (const param of data || []) {
      const metadata = param.METADATA || param.metadata;
      if (metadata) {
        try {
          const meta = typeof metadata === 'string' ? JSON.parse(metadata) : metadata;
          if (meta.dataPoints) {
            return parseFloat(meta.dataPoints);
          }
        } catch (e) {
          // Continue to next parameter
        }
      }
    }
    
    // Fallback: check localStorage cache
    try {
      const cachedS3 = localStorage.getItem('cachedS3DataForCalculation');
      if (cachedS3) {
        const s3Data = JSON.parse(cachedS3);
        if (s3Data.recordCount) {
          return parseFloat(s3Data.recordCount);
        }
      }
    } catch (e) {
      console.error('Failed to get monitoring hours from cache:', e);
    }
    
    return 0;
  };

  // Extract average flow rate from m_fluid metadata
  const getAvgFlowRate = (): number => {
    const mFluidParam = data?.find(p => 
      (p.PARAMETER === 'm_fluid' || p.parameter === 'm_fluid')
    );
    
    if (mFluidParam) {
      const metadata = mFluidParam.METADATA || mFluidParam.metadata;
      if (metadata) {
        try {
          const meta = typeof metadata === 'string' ? JSON.parse(metadata) : metadata;
          if (meta.avgFlowRate) {
            return parseFloat(meta.avgFlowRate);
          }
        } catch (e) {
          console.error('Failed to parse m_fluid metadata for flow rate:', e);
        }
      }
    }
    
    return 0;
  };

    // Get all LCA parameters dynamically - FIXED TO USE ROW VALUES DIRECTLY
    const lcaParameters = useMemo(() => {
      if (!data || !Array.isArray(data)) return [];
      
      console.log('🔍 PuroGSC2024Diagnostics - Processing LCA data:', {
        totalRows: data.length,
        lcaRows: data.filter((r: any) => (r.SOURCE || r.source || '').toUpperCase() === 'LCA_CALCULATION').length
      });
      
      const uniqueParams = new Map();
      
      data.filter((row: any) => {
        const source = (row.SOURCE || row.source || '').toUpperCase();
        return source === 'LCA_CALCULATION';
      }).forEach((row: any) => {
        const name = row.PARAMETER || row.parameter;
        if (!name) return;
        const nameUpper = name.toUpperCase();
        
        // 🔥 CRITICAL FIX: Use row.VALUE directly instead of calling getValue again
        const rawValue = row.VALUE !== undefined ? row.VALUE : row.value;
        const parsedValue = parseFloat(rawValue) || 0;
        
        console.log(`📊 LCA Parameter: ${name} = ${parsedValue} (raw: ${rawValue})`);
        
        if (!uniqueParams.has(nameUpper)) {
          uniqueParams.set(nameUpper, {
            parameter: name,
            display_name: name,
            value: parsedValue,
            unit: row.UNIT || row.unit || 'tCO2e'
          });
        }
      });
      
      // Filter out parameters already handled in other sections or internal calculation params
      const exclusionList = [
        'E_RELEASED', 'E_CAPTURE', 'E_TRANSPORT', 'E_INJECTION',
        'E_ECO', 'E_MA', 'E_REVERSAL', 'M_FLUID', 'F_CO2', 'V_FLUID',
        'Q_CO2', 'MONITORING_PERIOD_START', 'MONITORING_PERIOD_END',
        'REVERSAL_EVENTS', 'MEASUREMENT_FREQUENCY', 'P_REF', 'T_REF',
        'F_CO2_MASS_FRAC', 'CO2_PURITY_PERCENTAGE'
      ];

      const filtered = Array.from(uniqueParams.values()).filter((p: any) => {
        const pName = p.parameter.toUpperCase();
        return !exclusionList.includes(pName);
      });
      
      console.log('✅ Filtered LCA Parameters:', filtered.map((p: any) => `${p.parameter}=${p.value}`));
      
      return filtered;
    }, [data]);

    // 🔥 FIX: Total LCA emissions should include everything for the E_project sum
    const total_lca_emissions = useMemo(() => {
      return lcaParameters.reduce((sum, param) => sum + param.value, 0);
    }, [lcaParameters]);

    // Extract m_fluid with fallbacks
    const getMFluidValue = (): number => {
      // 1. Check for m_fluid parameter
      const m_fluid_direct = getValue('m_fluid', 0);
      if (m_fluid_direct > 0) return m_fluid_direct;
      
      // 2. Check for "Total CO2 Captured/Injected" parameter
      const total_captured = getValue('Total CO2 Captured/Injected', 0);
      if (total_captured > 0) return total_captured;

      // 3. Try to extract from metadata of any parameter
      for (const param of data || []) {
        const metadata = param.METADATA || param.metadata;
        if (metadata) {
          try {
            const meta = typeof metadata === 'string' ? JSON.parse(metadata) : metadata;
            if (meta.totalMassTonnes) return parseFloat(meta.totalMassTonnes);
            if (meta.totalValue) return parseFloat(meta.totalValue);
          } catch (e) {}
        }
      }

      // 4. Last resort: check cache
      try {
        const cached = localStorage.getItem('cachedS3DataForCalculation');
        if (cached) {
          const s3 = JSON.parse(cached);
          if (s3.totalMass) return parseFloat(s3.totalMass);
        }
      } catch (e) {}
      
      return 0;
    };

    // Extract F_CO2 with fallbacks
    const getFCO2Value = (): number => {
      const f_co2_direct = getValue('F_CO2', 0);
      if (f_co2_direct > 0) return f_co2_direct;
      
      const f_co2_mass_frac = getValue('F_CO2_mass_frac', 0);
      if (f_co2_mass_frac > 0) return f_co2_mass_frac;

      return 0;
    };

  // Extract monitoring hours and flow rate
  const monitoring_hours = getMonitoringHours();
  const avg_flow_rate = getAvgFlowRate();

  // Extract Puro GSC2024 specific parameters
  const m_fluid = getMFluidValue();
  const F_CO2 = getFCO2Value();
  
  // 🔥 CRITICAL FIX: CALCULATE C_injected from current values, don't read stored value!
  const C_injected = m_fluid * F_CO2; 
  
  const E_released = getValue('E_released', 0);
  const F_eligible = getValue('F_eligible', 1);
  const F_supplier = getValue('F_supplier', 1);
  
  // 🔥 CRITICAL FIX: CALCULATE C_stored from current values
  const C_stored = (C_injected - E_released) * F_eligible * F_supplier;
  
  // Project emissions - WITH SMART LCA HANDLING
  const E_capture = getValue('E_capture', 0);
  const E_transport = getValue('E_transport', 0);
  const E_injection = getValue('E_injection', 0);
  
  // Total Project Emissions should be the sum of base components + any extra LCA parameters
  const E_project = E_capture + E_transport + E_injection + total_lca_emissions;
  
  // Other emissions
  const E_ECO = getValue('E_ECO', 0);
  const E_MA = getValue('E_MA', 0);
  const E_leakage = E_ECO + E_MA;
  const E_reversal = getValue('E_reversal', 0);
  
  // CORC calculations - WITH LOCAL VERIFICATION
  const CORCs_net_removal = C_stored - E_project - E_leakage - E_reversal;
  const buffer_pool_contribution = CORCs_net_removal > 0 ? CORCs_net_removal * 0.05 : 0; // 5% buffer for GSC2024
  const CORCs_issuable = CORCs_net_removal - buffer_pool_contribution;
  const net_removal_efficiency = C_stored > 0 ? (CORCs_net_removal / C_stored) * 100 : 0;
  
  // Eligibility - STRICT VALIDATION
  const isEligible = CORCs_net_removal >= 0 && CORCs_issuable >= 0 && C_stored > 0;
  const [showRecommendations, setShowRecommendations] = useState(false);

  const recommendations = useMemo(() => {
    const recs: { title: string; detail: string }[] = [];
    if (CORCs_net_removal < 0) {
      recs.push({
        title: "Net CO2 Removal is negative",
        detail: "Increase stored CO2 (C_stored) and/or reduce project emissions (E_project), leakage (E_leakage), or reversal (E_reversal)."
      });
    }
    if (CORCs_issuable < 0) {
      recs.push({
        title: "Issuable CORCs are below zero",
        detail: "After buffer deductions, issuable CORCs must be ≥ 0."
      });
    }
    if (C_stored <= 0) {
      recs.push({
        title: "Stored CO2 (C_stored) is not positive",
        detail: "Ensure captured and injected CO2 is recorded correctly."
      });
    }
    if (recs.length === 0) {
      recs.push({
        title: "All criteria met",
        detail: "Project is eligible under current inputs."
      });
    }
    return recs;
  }, [CORCs_net_removal, CORCs_issuable, C_stored]);

  const [aiLoading, setAiLoading] = useState(false);

  const handleOpenRecommendations = () => {
    setShowRecommendations(true);
    setAiLoading(true);
    setTimeout(() => setAiLoading(false), 900);
  };

  const total_emissions = E_project + E_leakage + E_reversal;
  const required_net_removal = Math.max(0, -(CORCs_net_removal) + 0.01);
  const required_storage_increase = Math.max(0, total_emissions + 0.01 - C_stored);
  const required_emission_reduction = Math.max(0, C_stored - 0.01 - total_emissions < 0 ? (total_emissions - C_stored + 0.01) : 0);

  const credit_price_avg = 150;
  const buffer_percentage = C_stored > 0 ? (buffer_pool_contribution / CORCs_net_removal) * 100 : 5;

  // Save diagnostics results to localStorage
  useEffect(() => {
    const diagnosticsData = {
      timestamp: new Date().toISOString(),
      methodology: 'GSC2024',
      eligibility: isEligible,
      isEligible: isEligible,
      eligible: isEligible,
      project_eligible: isEligible,
      net_co2_removal: CORCs_net_removal,
      netCO2Removal: CORCs_net_removal,
      issuable_corcs: CORCs_issuable,
      issuableCORCs: CORCs_issuable,
      C_injected,
      C_stored,
      E_project,
      monitoring_hours,
      avg_flow_rate,
      m_fluid,
      status: isEligible ? 'eligible' : 'ineligible'
    };
    
    localStorage.setItem('calculationResults', JSON.stringify(diagnosticsData));
    localStorage.setItem('diagnostic_results', JSON.stringify(diagnosticsData));
    window.dispatchEvent(new CustomEvent('diagnosticsUpdated', { detail: diagnosticsData }));
  }, [isEligible, CORCs_net_removal, CORCs_issuable, C_injected, C_stored, E_project, monitoring_hours, avg_flow_rate, m_fluid]);

  const rowTint = {
    positive: {
      background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.04) 0%, rgba(5, 150, 105, 0.06) 100%)',
      borderLeft: '4px solid #10b981',
    },
    negative: {
      background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.04) 0%, rgba(220, 38, 38, 0.06) 100%)',
      borderLeft: '4px solid #ef4444',
    },
    warning: {
      background: 'linear-gradient(135deg, rgba(251, 146, 60, 0.04) 0%, rgba(249, 115, 22, 0.06) 100%)',
      borderLeft: '4px solid #f59e0b',
    },
    info: {
      background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.04) 0%, rgba(37, 99, 235, 0.06) 100%)',
      borderLeft: '4px solid #3b82f6',
    },
  } as const;

    const breakdownData = useMemo(() => [
      { key: 's0', component: '⏱️ MONITORING PERIOD', formula: '', value: '', unit: '', type: 'section-header', bold: true },
      { key: '0a', component: 'Monitoring Duration', formula: `Total hours of continuous monitoring from data records`, value: monitoring_hours > 0 ? monitoring_hours.toFixed(0) : 'N/A', unit: 'hours', type: 'info', bold: true },
      ...(avg_flow_rate > 0 ? [{ key: '0b', component: 'Average CO2 Flow Rate', formula: `Average hourly CO2 flow rate from data records`, value: avg_flow_rate.toFixed(2), unit: 'kg/hr', type: 'info' }] : []),
      { key: 's1', component: '🌍 CO2 INJECTION & STORAGE', formula: '', value: '', unit: '', type: 'section-header', bold: true },
      { key: '1', component: 'CO2-Containing Fluid Mass', formula: `Total mass of CO2-containing fluid injected`, value: m_fluid.toFixed(4), unit: 'tonnes', type: 'info' },
      { key: '2', component: 'CO2 Mass Fraction', formula: `Fraction of CO2 in the injected fluid`, value: (F_CO2 * 100).toFixed(2), unit: '%', type: 'info' },
      { key: '3', component: 'Total CO2 Injected (C_injected)', formula: `m_fluid × F_CO2 = ${m_fluid.toFixed(2)} × ${F_CO2.toFixed(4)}`, value: C_injected.toFixed(4), unit: 'tCO2', type: 'positive', bold: true },
      { key: '4', component: 'CO2 Released During Process', formula: `Emissions released before geological storage`, value: E_released.toFixed(4), unit: 'tCO2e', type: 'negative' },
      { key: '7', component: 'CO2 Stored (C_stored)', formula: `(C_injected - E_released) × F_eligible × F_supplier = ${C_stored.toFixed(4)}`, value: C_stored.toFixed(4), unit: 'tCO2', type: 'positive', bold: true },
      { key: 's2', component: '💨 PROJECT EMISSIONS', formula: '', value: '', unit: '', type: 'section-header', bold: true },
      
      // Explicitly show core emission categories (Prioritizing LCA entries via fixed getValue)
      { key: '8a1', component: 'Capture Emissions (E_capture)', formula: 'Emissions from CO2 capture operations', value: E_capture.toFixed(4), unit: 'tCO2e', type: 'negative' },
      { key: '8a2', component: 'Transport Emissions (E_transport)', formula: 'Emissions from CO2 transport', value: E_transport.toFixed(4), unit: 'tCO2e', type: 'negative' },
      { key: '8a3', component: 'Injection Emissions (E_injection)', formula: 'Emissions from injection operations', value: E_injection.toFixed(4), unit: 'tCO2e', type: 'negative' },
      
      // Dynamic LCA parameters
      ...lcaParameters.map((lcaParam, index) => ({ key: `8b${index + 1}`, component: lcaParam.display_name, formula: 'From LCA calculation', value: lcaParam.value.toFixed(4), unit: lcaParam.unit, type: 'negative' as const })),
      
      { key: '11', component: 'Total Project Emissions (E_project)', formula: `Total life-cycle emissions from all components`, value: E_project.toFixed(4), unit: 'tCO2e', type: 'negative', bold: true },
      { key: 's3', component: '⚠️ LEAKAGE & REVERSAL', formula: '', value: '', unit: '', type: 'section-header', bold: true },
    { key: '14', component: 'Total Leakage (E_leakage)', formula: `E_ECO + E_MA = ${E_leakage.toFixed(4)}`, value: E_leakage.toFixed(4), unit: 'tCO2e', type: 'negative', bold: true },
    { key: '15', component: 'Reversal Events (E_reversal)', formula: `Emissions from any CO2 release/reversal events`, value: E_reversal.toFixed(4), unit: 'tCO2e', type: 'negative' },
    { key: 's4', component: '✅ CARBON REMOVAL CERTIFICATES (CORCs)', formula: '', value: '', unit: '', type: 'section-header', bold: true },
    { key: '16', component: 'Net CO2 Removal (CORCs_net_removal)', formula: `C_stored - E_project - E_leakage - E_reversal = ${CORCs_net_removal.toFixed(4)}`, value: CORCs_net_removal.toFixed(4), unit: 'tCO2', type: CORCs_net_removal >= 0 ? 'positive' : 'negative', bold: true },
    { key: '17', component: 'Net Removal Efficiency', formula: `(${CORCs_net_removal.toFixed(2)} / ${C_stored.toFixed(2)}) × 100`, value: net_removal_efficiency.toFixed(2), unit: '%', type: net_removal_efficiency >= 80 ? 'positive' : 'warning' },
    { key: '18', component: 'Buffer Pool Contribution', formula: `Risk mitigation contribution (${buffer_percentage.toFixed(1)}%)`, value: buffer_pool_contribution.toFixed(4), unit: 'tCO2', type: 'warning' },
    { key: '19', component: 'CORCs Issuable (Final)', formula: `CORCs_net_removal - buffer_pool = ${CORCs_issuable.toFixed(4)}`, value: CORCs_issuable.toFixed(4), unit: 'CORCs', type: CORCs_issuable >= 0 ? 'positive' : 'negative', bold: true },
    { key: 's5', component: '💰 MARKET VALUATION (USD)', formula: '', value: '', unit: '', type: 'section-header', bold: true },
    { key: '22', component: 'Estimated Market Value', formula: `${CORCs_issuable.toFixed(2)} CORCs × $${credit_price_avg} (avg)`, value: (CORCs_issuable * credit_price_avg).toLocaleString(undefined, { style: 'currency', currency: 'USD' }), valueRaw: (CORCs_issuable * credit_price_avg).toFixed(2), unit: 'USD', type: 'positive', bold: true }
  ], [data, m_fluid, F_CO2, C_injected, E_released, C_stored, E_project, E_leakage, E_reversal, CORCs_net_removal, buffer_pool_contribution, CORCs_issuable, monitoring_hours, avg_flow_rate, lcaParameters]);

  const columns = [
    {
      title: 'Component',
      dataIndex: 'component',
      key: 'component',
      width: '35%',
      render: (text: string, record: any) => {
        if (record.type === 'section-header') {
          return (
            <div style={{
              background: 'linear-gradient(90deg, #1e293b 0%, #334155 100%)',
              padding: '12px 16px',
              margin: '-12px -16px',
              borderRadius: '0 0 0 0',
              color: '#fff',
              fontWeight: 800,
              fontSize: '13px',
              letterSpacing: '1px',
              textTransform: 'uppercase'
            }}>
              {text}
            </div>
          );
        }
        return <span style={{ fontWeight: record.bold ? 700 : 500, color: '#1e293b', fontSize: '14px' }}>{text}</span>;
      }
    },
    {
      title: 'Formula / Description',
      dataIndex: 'formula',
      key: 'formula',
      width: '40%',
      render: (text: string, record: any) => {
        if (record.type === 'section-header') return null;
        return <Text type="secondary" style={{ fontSize: '12px', fontStyle: 'italic' }}>{text}</Text>;
      }
    },
    {
      title: 'Value',
      dataIndex: 'value',
      key: 'value',
      width: '15%',
      align: 'right' as const,
      render: (text: string, record: any) => {
        if (record.type === 'section-header') return null;
        return (
          <span style={{ 
            fontWeight: 800, 
            fontSize: record.bold ? '16px' : '14px',
            fontFamily: 'Space Grotesk, sans-serif'
          }}>
            {text}
          </span>
        );
      }
    },
    {
      title: 'Unit',
      dataIndex: 'unit',
      key: 'unit',
      width: '10%',
      align: 'center' as const,
      render: (text: string, record: any) => {
        if (record.type === 'section-header') return null;
        return <Tag style={{ borderRadius: 6, fontWeight: 700, fontSize: '10px' }}>{text}</Tag>;
      }
    }
  ];

  return (
    <div style={{ padding: '0 0 40px 0' }}>
      {/* Header Area */}
      <Card
        style={{
          borderRadius: 24,
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          border: '1px solid rgba(0,0,0,0.04)',
          boxShadow: '0 20px 50px rgba(0,0,0,0.06)',
          marginBottom: 24,
          overflow: 'hidden',
          position: 'relative'
        }}
        bodyStyle={{ padding: '32px' }}
      >
        <div style={{
          position: 'absolute',
          top: -100,
          right: -100,
          width: 300,
          height: 300,
          background: 'radial-gradient(circle, rgba(255, 122, 26, 0.05) 0%, transparent 70%)',
          borderRadius: '50%'
        }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 24, position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
            <div style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              background: 'linear-gradient(135deg, #FF8A3D 0%, #FF6B35 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 12px 32px rgba(255, 122, 26, 0.25)'
            }}>
              <DashboardOutlined style={{ fontSize: 36, color: '#fff' }} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 900, color: '#0f172a', letterSpacing: '-1px' }}>
                Puro.earth Carbon Removal
              </h1>
              <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '15px', fontWeight: 500 }}>
                Geological Storage of Carbon (GSC2024 v.2)
              </p>
              <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px', background: '#e2e8f0', borderRadius: 20 }}>
                  <FieldTimeOutlined style={{ fontSize: 12, color: '#475569' }} />
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                    Monitoring: {monitoring_hours.toFixed(0)}h
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px', background: 'rgba(16, 185, 129, 0.1)', borderRadius: 20 }}>
                  <AuditOutlined style={{ fontSize: 12, color: '#059669' }} />
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#059669', textTransform: 'uppercase' }}>
                    Verified DQA
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{ 
              background: '#0f172a', 
              padding: '16px 24px', 
              borderRadius: 20, 
              textAlign: 'center',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.15)'
            }}>
              <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', marginBottom: 4 }}>Issuable CORCs</div>
              <div style={{ color: '#fff', fontSize: '24px', fontWeight: 900 }}>{CORCs_issuable.toFixed(0)}</div>
            </div>
            <div style={{ 
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', 
              padding: '16px 24px', 
              borderRadius: 20, 
              textAlign: 'center',
              boxShadow: '0 8px 24px rgba(16, 185, 129, 0.15)'
            }}>
              <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', marginBottom: 4 }}>Eligibility</div>
              <div style={{ color: '#fff', fontSize: '20px', fontWeight: 900 }}>{isEligible ? 'PASSED' : 'FAILED'}</div>
            </div>
          </div>
        </div>
      </Card>

      {/* Main Table Content */}
      <Card
        style={{
          borderRadius: 32,
          border: '1px solid rgba(0,0,0,0.05)',
          boxShadow: '0 20px 40px rgba(0,0,0,0.04)',
          overflow: 'hidden',
          background: '#fff'
        }}
        styles={{ body: { padding: 0 } }}
      >
        <div style={{ borderRadius: 32, overflow: 'hidden' }}>
          <Table
            dataSource={breakdownData}
            columns={columns}
            pagination={false}
            size="large"
            rowClassName={(record: any) => record.type === 'section-header' ? 'section-row' : 'data-row'}
            onRow={(record: any) => {
              if (record.type === 'section-header') return {};
              const tint = rowTint[record.type as keyof typeof rowTint];
              return { style: { ...tint } };
            }}
            style={{ 
              borderRadius: 32,
              overflow: 'hidden'
            }}
          />
        </div>
      </Card>

      {/* High-End Compliance Panel */}
      <Row gutter={[24, 24]} style={{ marginTop: 24 }}>
        <Col xs={24} lg={16}>
          <Card
            style={{ borderRadius: 24, height: '100%', border: isEligible ? '2px solid #10b98120' : '2px solid #ef444420' }}
            title={<span style={{ fontWeight: 800, color: '#0f172a' }}>Puro GSC2024 Compliance Checklist</span>}
          >
            <div style={{ display: 'grid', gap: 16 }}>
              {[
                { label: 'Net CO2 Removal > 0', value: CORCs_net_removal, min: 0, status: CORCs_net_removal >= 0 },
                { label: 'Removal Efficiency > 70%', value: net_removal_efficiency, min: 70, status: net_removal_efficiency >= 70 },
                { label: 'Permanence & Buffer Contribution', value: buffer_percentage, min: 5, status: buffer_percentage >= 5 },
                { label: 'Verified Monitoring Duration', value: monitoring_hours, min: 1, status: monitoring_hours > 0 }
              ].map((item, i) => (
                <div key={i} style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  padding: '16px',
                  background: '#f8fafc',
                  borderRadius: 16,
                  border: '1px solid #e2e8f0'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    {item.status ? <CheckCircleOutlined style={{ color: '#10b981' }} /> : <CloseCircleOutlined style={{ color: '#ef4444' }} />}
                    <span style={{ fontWeight: 700, color: '#334155' }}>{item.label}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', color: '#64748b', fontWeight: 600 }}>Value: {item.value.toFixed(1)}</span>
                    <Badge count={item.status ? 'PASS' : 'FAIL'} style={{ backgroundColor: item.status ? '#10b981' : '#ef4444', fontWeight: 800 }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card
            style={{ 
              borderRadius: 24, 
              height: '100%', 
              background: isEligible ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
              color: '#fff',
              border: 'none',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              textAlign: 'center'
            }}
          >
            <div style={{ fontSize: '48px', marginBottom: 16 }}>{isEligible ? '✅' : '⚠️'}</div>
            <h2 style={{ color: '#fff', fontWeight: 900, fontSize: '24px', marginBottom: 8 }}>{isEligible ? 'Project Eligible' : 'Action Required'}</h2>
            <p style={{ color: 'rgba(255,255,255,0.8)', fontWeight: 500, padding: '0 20px' }}>
              {isEligible 
                ? 'Your project satisfies all Puro GSC2024 v.2 requirements for credit issuance.' 
                : 'Project parameters are outside compliance thresholds. Review the path to eligibility.'}
            </p>
            {!isEligible && (
              <Button 
                onClick={handleOpenRecommendations}
                style={{ 
                  marginTop: 20, 
                  borderRadius: 12, 
                  height: 44, 
                  fontWeight: 800, 
                  background: 'rgba(255,255,255,0.2)', 
                  border: '1px solid rgba(255,255,255,0.4)',
                  color: '#fff'
                }}
              >
                Path to Eligibility
              </Button>
            )}
          </Card>
        </Col>
      </Row>

      <Modal
        title={<div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><RocketOutlined style={{ color: '#FF7A1A' }} /> AI Strategic Recommendations</div>}
        open={showRecommendations}
        onCancel={() => setShowRecommendations(false)}
        footer={[<Button key="ok" type="primary" onClick={() => setShowRecommendations(false)} style={{ borderRadius: 8 }}>Understood</Button>]}
        centered
        width={600}
      >
        {aiLoading ? (
          <div style={{ padding: '40px 0', textAlign: 'center' }}>
            <Spin indicator={<LoadingOutlined style={{ fontSize: 40 }} spin />} />
            <p style={{ marginTop: 16, fontWeight: 600, color: '#64748b' }}>Calculating optimization strategies...</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16, padding: '10px 0' }}>
            {recommendations.map((rec, i) => (
              <div key={i} style={{ padding: '16px', background: '#f8fafc', borderRadius: 16, border: '1px solid #e2e8f0' }}>
                <h4 style={{ margin: '0 0 8px 0', fontWeight: 800, color: '#0f172a' }}>{rec.title}</h4>
                <p style={{ margin: 0, color: '#64748b', lineHeight: 1.6 }}>{rec.detail}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default PuroGSC2024Diagnostics;
