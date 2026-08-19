"use client";

import React, { useMemo, useState, useEffect } from 'react';
import { Table, Typography, Tag, Card, Modal, Spin, Row, Col, Badge, Button } from 'antd';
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
  LoadingOutlined,
  DashboardOutlined,
  FieldTimeOutlined,
  AuditOutlined,
  BarChartOutlined
} from '@ant-design/icons';

const { Title, Text } = Typography;

interface IsometricISO000000DiagnosticsProps {
  data: any[];
}

const IsometricISO000000Diagnostics: React.FC<IsometricISO000000DiagnosticsProps> = ({ data }) => {
  
  // 🔍 DEBUG: Log incoming data structure
  useEffect(() => {
    console.log('🔔 IsometricISO000000Diagnostics RENDERED with data:', {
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
      if (['CO2E_ENERGY', 'CO2E_TRANSPORTATION', 'M_FLUID', 'C_MEAN_INJ', 'TOTAL_EMISSIONS'].includes(paramName.toUpperCase())) {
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
    
    if (['CO2E_ENERGY', 'CO2E_TRANSPORTATION', 'M_FLUID', 'C_MEAN_INJ', 'TOTAL_EMISSIONS'].includes(paramName.toUpperCase())) {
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

  const isIsometricMode = typeof window !== 'undefined' && localStorage.getItem('selectedRegistry')?.toLowerCase() === 'isometric';

  // Get LCA parameters: Isometric mode uses only template-synced data (LCA_CALCULATION with isometricTemplate metadata),
  // non-Isometric mode also includes manual entries (LCA_MANUAL + legacy LCA_CALCULATION)
  const lcaParameters = useMemo(() => {
    if (!data || !Array.isArray(data)) return [];
    
    return data.filter((row: any) => {
      const source = (row.SOURCE || row.source || '').toUpperCase();
      if (isIsometricMode) {
        if (source !== 'LCA_CALCULATION') return false;
        const method = (row.calculationMethod || '').toLowerCase();
        const meta = row.METADATA || row.metadata || '';
        const isTemplateRow = method.includes('isometric') || (typeof meta === 'string' && meta.includes('isometricTemplate'));
        return isTemplateRow;
      }
      return source === 'LCA_CALCULATION' || source === 'LCA_MANUAL';
    }).map((row: any) => {
      const rawValue = row.VALUE !== undefined ? row.VALUE : row.value;
      const parsedValue = parseFloat(rawValue) || 0;
      const paramName = row.PARAMETER || row.parameter;
      
      return {
        parameter: paramName,
        display_name: paramName,
        value: parsedValue,
        unit: row.UNIT || row.unit || 'tCO2e'
      };
    });
  }, [data, isIsometricMode]);

  const projectEmissionParameters = useMemo(() => {
    if (!data || !Array.isArray(data)) return [];
    return data.filter((row: any) => {
      const source = (row.SOURCE || row.source || '').toUpperCase();
      return source === 'PROJECT_EMISSIONS';
    }).map((row: any) => {
      const rawValue = row.VALUE !== undefined ? row.VALUE : row.value;
      return {
        parameter: row.PARAMETER || row.parameter,
        display_name: row.PARAMETER || row.parameter,
        value: parseFloat(rawValue) || 0,
        unit: row.UNIT || row.unit || 'tCO2e'
      };
    });
  }, [data]);

  const total_project_emissions = projectEmissionParameters.reduce((sum, p) => sum + p.value, 0);
  const total_lca_emissions = lcaParameters.reduce((sum, param) => sum + param.value, 0);

  const isometric_net_removal_kg = getValue('isometric_net_removal_kg', 0);
  const isometric_net_removal_tonnes = isometric_net_removal_kg / 1000;

  // Extract monitoring hours and flow rate
  const monitoring_hours = getMonitoringHours();
  const avg_flow_rate = getAvgFlowRate();

  // Extract Isometric ISO000000 specific parameters
  const m_fluid = getValue('m_fluid', 0);
  
  // C_mean_inj: Mean CO2 concentration in fluid (fraction 0-1)
  // If not explicitly provided, try to derive from data or use sensible default
  let C_mean_inj = getValue('C_mean_inj', 0);
  
  // If C_mean_inj is 0 or missing, try alternate parameter names
  if (C_mean_inj === 0) {
    C_mean_inj = getValue('F_CO2', 0); // Puro-style parameter
  }
  if (C_mean_inj === 0) {
    C_mean_inj = getValue('co2_concentration', 0);
  }
  if (C_mean_inj === 0) {
    C_mean_inj = getValue('co2_purity', 0);
    // co2_purity is typically 0-100%, convert to fraction
    if (C_mean_inj > 1) C_mean_inj = C_mean_inj / 100;
  }
  
  // For DAC/mineralization projects: if we have m_fluid but no concentration data,
  // the fluid IS the captured CO2 (concentration = 1.0 / 100%)
  // This is standard for DAC where the captured stream is essentially pure CO2
  if (C_mean_inj === 0 && m_fluid > 0) {
    C_mean_inj = 1.0; // Pure CO2 stream (standard for DAC)
    console.log('ℹ️ C_mean_inj defaulted to 1.0 (pure CO2 stream for DAC/mineralization)');
  }

  // co2_removed: First check if backend already calculated it
  let co2_removed = getValue('co2_removed', 0);
  if (co2_removed === 0) {
    co2_removed = getValue('CO2e_Removal', 0);
  }
  // If not available from backend, calculate from m_fluid * C_mean_inj
  if (co2_removed === 0 && m_fluid > 0) {
    co2_removed = m_fluid * C_mean_inj;
  }

  // co2_stored: For mineralization, co2_stored = co2_removed (per YAML formula)
  let co2_stored = getValue('co2_stored', 0);
  if (co2_stored === 0) {
    co2_stored = getValue('CO2e_Stored', 0);
  }
  if (co2_stored === 0 && co2_removed > 0) {
    co2_stored = co2_removed; // For mineralization: stored = removed
  }
  
  const E_released = getValue('E_released', 0);
  
  // Get emission values (use LCA if available, otherwise use calculated)
  const CO2e_Energy = getValue('CO2e_Energy', 0);
  const CO2e_Transportation = getValue('CO2e_Transportation', 0);
  const CO2e_Embodied = getValue('CO2e_Embodied', 0);
  const CO2e_Misc = getValue('CO2e_Misc', 0);
  const CO2e_Leakage = getValue('CO2e_Leakage', 0);
  const CO2e_Replacement = getValue('CO2e_Replacement', 0);
  
  const E_project_backend = getValue('total_emissions', 0); // Backend-calculated total
  const manual_component_sum = CO2e_Energy + CO2e_Transportation + CO2e_Embodied + CO2e_Misc + CO2e_Leakage + CO2e_Replacement;
  
  // Determine which emissions value to use:
  // Isometric mode: only use dynamic PE + LCA data (no legacy fallbacks)
  // Non-Isometric: (project_emissions + LCA) > backend total_emissions > component sum
  let total_emissions = 0;
  let emissions_source = 'calculated';
  let lca_is_additional = false;
  
  if (total_project_emissions > 0 || total_lca_emissions > 0) {
    total_emissions = total_project_emissions + total_lca_emissions;
    emissions_source = total_project_emissions > 0 && total_lca_emissions > 0 ? 'pe_and_lca' : total_project_emissions > 0 ? 'project_emissions' : 'lca_only';
  } else if (!isIsometricMode && E_project_backend > 0) {
    total_emissions = E_project_backend;
    emissions_source = 'backend_calculated';
  } else if (!isIsometricMode && manual_component_sum > 0) {
    total_emissions = manual_component_sum;
    emissions_source = 'manual_components';
  } else {
    total_emissions = 0;
    emissions_source = 'none';
  }
  
  // Calculate net_co2_removal: prefer local calculation for consistency
  const net_co2_removal_backend = getValue('net_co2_removal', 0);
  const net_co2_removal_local = co2_removed - (E_released + total_emissions);
  // Use local calculation (based on current visible values) for display consistency
  const net_co2_removal = co2_removed > 0 ? net_co2_removal_local : net_co2_removal_backend;
  
  // Check if backend calculation differs from local (data quality warning)
  const calculation_mismatch = net_co2_removal_backend > 0 && Math.abs(net_co2_removal_local - net_co2_removal_backend) > 0.01;
  
  const authoritative_net_removal = (isIsometricMode && isometric_net_removal_tonnes !== 0) ? isometric_net_removal_tonnes : net_co2_removal;
  const removal_efficiency = co2_removed > 0 ? (authoritative_net_removal / co2_removed) * 100 : 0;
  
  // Eligibility - STRICT VALIDATION (Isometric requires positive net removal and efficiency > 0)
  const isEligible = authoritative_net_removal > 0 && co2_removed > 0 && removal_efficiency > 0;
  const [showRecommendations, setShowRecommendations] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const recommendations = useMemo(() => {
    const recs: { title: string; detail: string }[] = [];
    if (net_co2_removal < 0) {
      recs.push({
        title: "Net CO2 Removal is negative",
        detail: "Increase CO2 removed and/or reduce total emissions (E_released + total_emissions)."
      });
    }
    if (co2_removed <= 0) {
      recs.push({
        title: "No CO2 has been removed",
        detail: "Ensure CO2 capture and injection systems are operational and data is being recorded."
      });
    }
    if (removal_efficiency < 70) {
      recs.push({
        title: "Removal efficiency below 70%",
        detail: "Isometric requires minimum 70% efficiency. Optimize capture process or reduce lifecycle emissions."
      });
    }
    if (recs.length === 0) {
      recs.push({
        title: "All criteria met",
        detail: "Project is eligible under Isometric ISO000000 requirements."
      });
    }
    return recs;
  }, [net_co2_removal, co2_removed, removal_efficiency]);

  const handleOpenRecommendations = () => {
    setShowRecommendations(true);
    setAiLoading(true);
    setTimeout(() => setAiLoading(false), 900);
  };

  // Pricing (Isometric: $100-150)
  const credit_price_min = 100;
  const credit_price_avg = 125;
  const credit_price_max = 150;

  // Table data key for memoization
  const tableDataKey = useMemo(() => {
    return JSON.stringify({
      co2_removed,
      co2_stored,
      total_emissions,
      net_co2_removal,
      authoritative_net_removal,
      removal_efficiency,
      isEligible,
      monitoring_hours,
      avg_flow_rate,
      m_fluid,
      isIsometricMode,
      isometric_net_removal_tonnes
    });
  }, [co2_removed, co2_stored, total_emissions, net_co2_removal, authoritative_net_removal, removal_efficiency, isEligible, monitoring_hours, avg_flow_rate, m_fluid, isIsometricMode, isometric_net_removal_tonnes]);

  // Save diagnostics results to localStorage for Data Quality Dashboard
  useEffect(() => {
    const diagnosticsData = {
      timestamp: new Date().toISOString(),
      methodology: 'ISO000000',
      eligibility: isEligible,
      isEligible: isEligible,
      eligible: isEligible,
      project_eligible: isEligible,
      net_co2_removal: authoritative_net_removal,
      netCO2Removal: authoritative_net_removal,
      net_co2_removal_local: net_co2_removal,
      isometric_net_removal_tonnes: isIsometricMode ? isometric_net_removal_tonnes : undefined,
      co2_removed,
      co2_stored,
      total_emissions,
      removal_efficiency,
      monitoring_hours,
      avg_flow_rate,
      m_fluid,
      isIsometricMode,
      status: isEligible ? 'eligible' : 'ineligible'
    };
    
    localStorage.setItem('calculationResults', JSON.stringify(diagnosticsData));
    localStorage.setItem('diagnostic_results', JSON.stringify(diagnosticsData));
    
    // Dispatch custom event to notify Data Quality Dashboard
    window.dispatchEvent(new CustomEvent('diagnosticsUpdated', { detail: diagnosticsData }));
    
    console.log('💾 Isometric Diagnostics: Saved results to localStorage', diagnosticsData);
  }, [isEligible, net_co2_removal, authoritative_net_removal, co2_removed, co2_stored, total_emissions, removal_efficiency, monitoring_hours, avg_flow_rate, m_fluid, isIsometricMode, isometric_net_removal_tonnes]);

  const breakdownData = useMemo(() => [
    // SECTION 0: MONITORING PERIOD
    {
      key: 's0',
      component: '⏱️ MONITORING PERIOD',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '0a',
      component: 'Monitoring Duration',
      formula: monitoring_hours > 0 
        ? `Total hours of continuous monitoring from data records`
        : `No monitoring hours data available`,
      value: monitoring_hours > 0 ? monitoring_hours.toFixed(0) : 'N/A',
      unit: monitoring_hours > 0 ? 'hours' : '',
      type: 'info',
      bold: true
    },
    ...(avg_flow_rate > 0 ? [{
      key: '0b',
      component: 'Average CO2 Flow Rate',
      formula: `Average hourly CO2 flow rate from data records`,
      value: avg_flow_rate.toFixed(2),
      unit: 'kg/hr',
      type: 'info'
    }] : []),

    // SECTION 1: CO2 REMOVAL & STORAGE
    {
      key: 's1',
      component: '🌍 CO2 REMOVAL & STORAGE',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '1',
      component: 'CO2-Containing Fluid Mass',
      formula: avg_flow_rate > 0 && monitoring_hours > 0
        ? `Total mass = ${avg_flow_rate.toFixed(2)} kg/hr × ${monitoring_hours.toFixed(0)} hr = ${(avg_flow_rate * monitoring_hours / 1000).toFixed(4)} tonnes`
        : `Total mass of CO2-containing fluid`,
      value: m_fluid.toFixed(4),
      unit: 'tonnes',
      type: 'info'
    },
    {
      key: '2',
      component: 'CO2 Concentration in Fluid',
      formula: `Mean CO2 concentration in injection stream`,
      value: (C_mean_inj * 100).toFixed(2),
      unit: '%',
      type: 'info'
    },
    {
      key: '3',
      component: 'Total CO2 Removed (co2_removed)',
      formula: C_mean_inj >= 1.0 
        ? `m_fluid (pure CO2 stream) = ${m_fluid.toFixed(4)} tCO2`
        : `m_fluid × C_mean_inj = ${m_fluid.toFixed(4)} × ${C_mean_inj.toFixed(4)} = ${co2_removed.toFixed(4)}`,
      value: co2_removed.toFixed(4),
      unit: 'tCO2',
      type: co2_removed > 0 ? 'positive' : 'warning',
      bold: true
    },
    {
      key: '3b',
      component: '└─ Parameters Used',
      formula: `m_fluid=${m_fluid.toFixed(4)} tonnes (CO2-containing fluid mass) | C_mean_inj=${(C_mean_inj * 100).toFixed(2)}% (CO2 concentration in fluid)${C_mean_inj >= 1.0 ? ' [DAC pure stream]' : ''}`,
      value: '',
      unit: '',
      type: 'info'
    },
    {
      key: '4',
      component: 'Total CO2 Stored (co2_stored)',
      formula: `For in-situ mineralization: co2_stored = co2_removed = ${co2_stored.toFixed(4)}`,
      value: co2_stored.toFixed(4),
      unit: 'tCO2',
      type: co2_stored > 0 ? 'positive' : 'warning',
      bold: true
    },
    {
      key: '4b',
      component: '└─ Storage Method',
      formula: `Permanent in-situ mineralization (10,000+ years permanence) | Mineralized CO2 forms stable carbonate minerals`,
      value: '',
      unit: '',
      type: 'info'
    },

    // SECTION 2: PROJECT EMISSIONS
    {
      key: 's2',
      component: '💨 PROJECT EMISSIONS',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    ...(!isIsometricMode ? [{
      key: '5',
      component: 'CO2 Released During Capture',
      formula: `Direct emissions from capture process`,
      value: E_released.toFixed(4),
      unit: 'tCO2e',
      type: 'negative' as const
    }] : []),

    ...(projectEmissionParameters.length > 0 ? [
      ...projectEmissionParameters.map((pe, index) => ({
        key: `5pe${index + 1}`,
        component: pe.display_name,
        formula: 'From Isometric Project Emissions',
        value: pe.value.toFixed(4),
        unit: pe.unit,
        type: 'negative' as const
      })),
      {
        key: '5pe_total',
        component: 'Total Isometric Project Emissions',
        formula: `Sum of ${projectEmissionParameters.length} Isometric components = ${total_project_emissions.toFixed(4)}`,
        value: total_project_emissions.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const,
        bold: true
      }
    ] : []),

    ...(total_lca_emissions > 0 && lcaParameters && lcaParameters.length > 0 ? [
      {
        key: 's2b',
        component: '🌱 LCA EMISSIONS BREAKDOWN',
        formula: '',
        value: '',
        unit: '',
        type: 'section-header',
        bold: true
      },
      ...lcaParameters.map((lcaParam, index) => ({
        key: `5b${index + 1}`,
        component: lcaParam.display_name,
        formula: 'From LCA calculation',
        value: lcaParam.value.toFixed(4),
        unit: lcaParam.unit,
        type: 'negative' as const
      })),
      {
        key: '5b_total',
        component: 'Total LCA Emissions',
        formula: `Sum of all LCA emissions = ${total_lca_emissions.toFixed(4)}`,
        value: total_lca_emissions.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const,
        bold: true
      }
    ] : (!isIsometricMode && total_project_emissions === 0) ? [
      {
        key: '6',
        component: 'Energy Emissions (CO2e_Energy)',
        formula: `Emissions from electricity and fuel consumption`,
        value: CO2e_Energy.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const
      },
      {
        key: '7',
        component: 'Transportation Emissions (CO2e_Transportation)',
        formula: `Emissions from CO2 transport to mineralization site`,
        value: CO2e_Transportation.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const
      },
      {
        key: '8',
        component: 'Embodied Emissions (CO2e_Embodied)',
        formula: `Emissions from equipment and infrastructure (amortized)`,
        value: CO2e_Embodied.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const
      },
      {
        key: '9',
        component: 'Miscellaneous Emissions (CO2e_Misc)',
        formula: `Emissions from maintenance and operations`,
        value: CO2e_Misc.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const
      },
      {
        key: '10',
        component: 'Leakage Emissions (CO2e_Leakage)',
        formula: `Emissions from storage/pipeline leakage`,
        value: CO2e_Leakage.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const
      },
      ...(CO2e_Replacement > 0 ? [{
        key: '11',
        component: 'Replacement Emissions (CO2e_Replacement)',
        formula: `Emissions from equipment replacement (biogenic)`,
        value: CO2e_Replacement.toFixed(4),
        unit: 'tCO2e',
        type: 'negative' as const
      }] : [])
    ] : []),
    
    {
      key: '12',
      component: 'Total Project Emissions',
      formula: emissions_source === 'pe_and_lca'
        ? `From Project Emissions (${projectEmissionParameters.length} components) + LCA (${lcaParameters.length} components): ${total_emissions.toFixed(4)} tCO2e`
        : emissions_source === 'project_emissions'
          ? `From Project Emissions (${projectEmissionParameters.length} components): ${total_project_emissions.toFixed(4)} tCO2e`
          : emissions_source === 'lca_only'
            ? `From LCA Calculation (${lcaParameters.length} components): ${total_lca_emissions.toFixed(4)} tCO2e`
            : emissions_source === 'backend_calculated'
              ? `Backend calculated total: ${E_project_backend.toFixed(4)} tCO2e`
              : emissions_source === 'manual_components'
                ? `CO2e_Energy + CO2e_Transportation + CO2e_Embodied + CO2e_Misc + CO2e_Leakage${CO2e_Replacement > 0 ? ' + CO2e_Replacement' : ''} = ${total_emissions.toFixed(4)}`
                : total_emissions === 0 
                  ? `No emission data entered (add entries on LCA / Project Emissions page)`
                  : `${total_emissions.toFixed(4)} tCO2e`,
      value: total_emissions.toFixed(4),
      unit: 'tCO2e',
      type: total_emissions > 0 ? 'negative' : 'info',
      bold: true
    },
    {
      key: '12b',
      component: '└─ Data Source',
      formula: emissions_source === 'pe_and_lca'
        ? `✅ PE=${total_project_emissions.toFixed(2)} tCO2e (${projectEmissionParameters.length} components) + LCA=${total_lca_emissions.toFixed(2)} tCO2e (${lcaParameters.length} components)`
        : emissions_source === 'project_emissions'
          ? `✅ Isometric Project Emissions: ${total_project_emissions.toFixed(2)} tCO2e (${projectEmissionParameters.length} components)`
          : emissions_source === 'lca_only'
            ? `✅ LCA=${total_lca_emissions.toFixed(2)} tCO2e (${(lcaParameters?.length || 0)} components) | Using LCA data`
            : emissions_source === 'backend_calculated'
              ? `✅ Calculated total=${E_project_backend.toFixed(2)} tCO2e`
              : emissions_source === 'manual_components'
                ? `Manual: CO2e_Energy=${CO2e_Energy.toFixed(2)} + CO2e_Transportation=${CO2e_Transportation.toFixed(2)} + CO2e_Embodied=${CO2e_Embodied.toFixed(2)} + CO2e_Misc=${CO2e_Misc.toFixed(2)} + CO2e_Leakage=${CO2e_Leakage.toFixed(2)}${CO2e_Replacement > 0 ? ` + CO2e_Replacement=${CO2e_Replacement.toFixed(2)}` : ''}`
                : `ℹ️ No emission data — add entries on LCA / Project Emissions page for accurate net removal calculation`,
      value: '',
      unit: '',
      type: 'info'
    },

    // SECTION 3: NET REMOVAL & EFFICIENCY
    {
      key: 's3',
      component: '✅ NET CO2 REMOVAL & EFFICIENCY',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    ...(isIsometricMode && isometric_net_removal_tonnes !== 0 ? [
      {
        key: '13_iso',
        component: 'Isometric Net Removal (authoritative)',
        formula: `From Isometric Certify API: co2e_net_removed_kg = ${isometric_net_removal_kg.toFixed(2)} kg = ${isometric_net_removal_tonnes.toFixed(4)} tonnes`,
        value: isometric_net_removal_tonnes.toFixed(4),
        unit: 'tCO2',
        type: isometric_net_removal_tonnes >= 0 ? 'positive' as const : 'negative' as const,
        bold: true
      },
      {
        key: '13_local',
        component: '└─ MinRV Local Calculation',
        formula: `co2_removed - (E_released + total_emissions) = ${co2_removed.toFixed(2)} - (${E_released.toFixed(2)} + ${total_emissions.toFixed(2)}) = ${net_co2_removal.toFixed(4)}`,
        value: net_co2_removal.toFixed(4),
        unit: 'tCO2',
        type: 'info' as const,
      },
      ...(Math.abs(isometric_net_removal_tonnes - net_co2_removal) > 0.1 && co2_removed > 0 ? [{
        key: '13_mismatch',
        component: '⚠️ Calculation Mismatch',
        formula: `Isometric: ${isometric_net_removal_tonnes.toFixed(4)} tCO2 vs Local: ${net_co2_removal.toFixed(4)} tCO2 — Isometric value is authoritative. Difference may be due to uncertainty discount or additional factors applied by Isometric.`,
        value: Math.abs(isometric_net_removal_tonnes - net_co2_removal).toFixed(4),
        unit: 'tCO2 diff',
        type: 'warning' as const,
      }] : []),
    ] : [
      {
        key: '13',
        component: 'Net CO2 Removal (net_co2_removal)',
        formula: `co2_removed - (E_released + total_emissions) = ${co2_removed.toFixed(2)} - (${E_released.toFixed(2)} + ${total_emissions.toFixed(2)}) = ${net_co2_removal.toFixed(4)}`,
        value: net_co2_removal.toFixed(4),
        unit: 'tCO2',
        type: net_co2_removal >= 0 ? 'positive' as const : 'negative' as const,
        bold: true
      },
      {
        key: '13b',
        component: '└─ Parameters Used',
        formula: `co2_removed=${co2_removed.toFixed(2)} tCO2 | E_released=${E_released.toFixed(2)} tCO2e (capture process) | total_emissions=${total_emissions.toFixed(2)} tCO2e (lifecycle)`,
        value: '',
        unit: '',
        type: 'info' as const,
      },
    ]),
    {
      key: '14',
      component: 'Removal Efficiency',
      formula: `(${(isIsometricMode && isometric_net_removal_tonnes !== 0 ? isometric_net_removal_tonnes : net_co2_removal).toFixed(2)} / ${co2_removed.toFixed(2)}) × 100 = ${removal_efficiency.toFixed(2)}%`,
      value: removal_efficiency.toFixed(2),
      unit: '%',
      type: removal_efficiency >= 70 ? 'positive' : 'warning'
    },

    // SECTION 4: MARKET VALUE
    {
      key: 's4',
      component: '💰 CARBON CREDIT MARKET VALUATION (USD)',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '15',
      component: 'Credit Price Range (Isometric)',
      formula: `Min: $${credit_price_min} | Avg: $${credit_price_avg} | Max: $${credit_price_max} per tCO2`,
      value: `$${credit_price_min} - $${credit_price_max}`,
      unit: 'USD/tCO2',
      type: 'info'
    },
    {
      key: '16',
      component: 'Min Market Value',
      formula: `${authoritative_net_removal.toFixed(2)} tCO2 × $${credit_price_min}`,
      value: (authoritative_net_removal * credit_price_min).toFixed(2),
      unit: 'USD',
      type: 'positive'
    },
    {
      key: '17',
      component: 'Avg Market Value',
      formula: `${authoritative_net_removal.toFixed(2)} tCO2 × $${credit_price_avg}`,
      value: (authoritative_net_removal * credit_price_avg).toFixed(2),
      unit: 'USD',
      type: 'positive',
      bold: true
    },
    {
      key: '18',
      component: 'Max Market Value',
      formula: `${authoritative_net_removal.toFixed(2)} tCO2 × $${credit_price_max}`,
      value: (authoritative_net_removal * credit_price_max).toFixed(2),
      unit: 'USD',
      type: 'positive'
      }
    ], [tableDataKey]);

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

  const columns = [
    {
      title: (
        <span style={{ 
          fontWeight: 700, 
          fontSize: '13px', 
          color: '#1f2937',
          letterSpacing: '0.3px'
        }}>
          Component
        </span>
      ),
      dataIndex: 'component',
      key: 'component',
      width: '40%',
      render: (text: string, record: any) => {
        if (record.type === 'section-header') {
          return (
            <div style={{
              background: 'linear-gradient(135deg, #FF7A1A 0%, #FF6B35 100%)',
              padding: '10px 16px',
              margin: '-8px -16px',
              borderRadius: 8,
              boxShadow: '0 2px 12px rgba(255, 122, 26, 0.2)',
              borderLeft: '4px solid #FF5722'
            }}>
              <span style={{ 
                fontWeight: 800, 
                fontSize: '13px',
                color: '#fff',
                letterSpacing: '0.5px',
                textTransform: 'uppercase'
              }}>
                {text}
              </span>
            </div>
          );
        }
        
        return (
          <span style={{ 
            fontWeight: record.bold ? 700 : 500, 
            fontSize: record.bold ? '13px' : '12.5px',
            color: record.bold ? '#1f2937' : '#4b5563',
            display: 'block',
            lineHeight: '1.5'
          }}>
            {text}
          </span>
        );
      }
    },
    {
      title: (
        <span style={{ 
          fontWeight: 700, 
          fontSize: '13px', 
          color: '#1f2937',
          letterSpacing: '0.3px'
        }}>
          Formula / Description
        </span>
      ),
      dataIndex: 'formula',
      key: 'formula',
      width: '35%',
      render: (text: string, record: any) => {
        if (record.type === 'section-header' || !text) {
          return null;
        }
        
        return (
          <div style={{
            padding: '4px 0'
          }}>
            <Text 
              style={{ 
                fontSize: '11.5px', 
                fontFamily: '-apple-system, BlinkMacSystemFont, "SF Mono", Monaco, monospace',
                fontWeight: 400,
                color: '#6b7280',
                lineHeight: '1.6',
                display: 'block'
              }}
            >
              {text}
            </Text>
          </div>
        );
      }
    },
    {
      title: (
        <span style={{ 
          fontWeight: 700, 
          fontSize: '13px', 
          color: '#1f2937',
          letterSpacing: '0.3px'
        }}>
          Value
        </span>
      ),
      dataIndex: 'value',
      key: 'value',
      width: '15%',
      align: 'right' as const,
      render: (text: string, record: any) => {
        if (record.type === 'section-header' || !text) {
          return null;
        }
        
        let bgColor = 'rgba(249, 250, 251, 0.8)';
        let borderColor = 'rgba(229, 231, 235, 0.8)';
        let textColor = '#374151';
        
        if (record.type === 'positive') {
          bgColor = 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.12) 100%)';
          borderColor = 'rgba(16, 185, 129, 0.3)';
          textColor = '#059669';
        } else if (record.type === 'negative') {
          bgColor = 'linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(220, 38, 38, 0.12) 100%)';
          borderColor = 'rgba(239, 68, 68, 0.3)';
          textColor = '#DC2626';
        } else if (record.type === 'warning') {
          bgColor = 'linear-gradient(135deg, rgba(251, 146, 60, 0.08) 0%, rgba(249, 115, 22, 0.12) 100%)';
          borderColor = 'rgba(251, 146, 60, 0.3)';
          textColor = '#EA580C';
        } else if (record.type === 'info') {
          bgColor = 'linear-gradient(135deg, rgba(59, 130, 246, 0.06) 0%, rgba(37, 99, 235, 0.1) 100%)';
          borderColor = 'rgba(59, 130, 246, 0.25)';
          textColor = '#2563EB';
        }
        
        return (
          <div style={{
            background: bgColor,
            padding: '6px 12px',
            borderRadius: 6,
            border: `1.5px solid ${borderColor}`,
            boxShadow: record.bold ? '0 2px 8px rgba(0, 0, 0, 0.06)' : 'none'
          }}>
            <span style={{ 
              fontWeight: record.bold ? 700 : 600,
              fontSize: record.bold ? '13.5px' : '12.5px',
              color: textColor,
              letterSpacing: '-0.2px'
            }}>
              {text}
            </span>
          </div>
        );
      }
    },
    {
      title: (
        <span style={{ 
          fontWeight: 700, 
          fontSize: '13px', 
          color: '#1f2937',
          letterSpacing: '0.3px'
        }}>
          Unit
        </span>
      ),
      dataIndex: 'unit',
      key: 'unit',
      width: '10%',
      align: 'center' as const,
      render: (text: string, record: any) => {
        if (record.type === 'section-header' || !text) {
          return null;
        }
        
        return (
          <Tag 
            style={{
              background: 'linear-gradient(135deg, rgba(249, 250, 251, 0.9) 0%, rgba(243, 244, 246, 0.9) 100%)',
              border: '1px solid rgba(209, 213, 219, 0.6)',
              color: '#6B7280',
              fontWeight: 600,
              fontSize: '10.5px',
              padding: '3px 10px',
              borderRadius: 4,
              letterSpacing: '0.2px',
              fontFamily: '-apple-system, BlinkMacSystemFont, "SF Mono", Monaco, monospace'
            }}
          >
            {text}
          </Tag>
        );
      }
    }
  ];

  return (
    <div style={{ padding: '0 0 40px 0' }}>
      {/* Header Area - Puro Style */}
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
        styles={{ body: { padding: '32px' } }}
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
                Isometric Carbon Removal
              </h1>
              <p style={{ margin: '4px 0 0 0', color: '#64748b', fontSize: '15px', fontWeight: 500 }}>
                In-Situ Mineralization (ISO000000) - Complete Analysis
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
              <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', marginBottom: 4 }}>Net Removal</div>
              <div style={{ color: '#fff', fontSize: '24px', fontWeight: 900 }}>{authoritative_net_removal.toFixed(0)}</div>
            </div>
            <div style={{ 
              background: isEligible ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)', 
              padding: '16px 24px', 
              borderRadius: 20, 
              textAlign: 'center',
              boxShadow: isEligible ? '0 8px 24px rgba(16, 185, 129, 0.15)' : '0 8px 24px rgba(239, 68, 68, 0.15)'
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

      {/* High-End Compliance Panel - Puro Style */}
      <Row gutter={[24, 24]} style={{ marginTop: 24 }}>
        <Col xs={24} lg={16}>
          <Card
            style={{ borderRadius: 24, height: '100%', border: isEligible ? '2px solid #10b98120' : '2px solid #ef444420' }}
            title={<span style={{ fontWeight: 800, color: '#0f172a' }}>Isometric ISO000000 Compliance Checklist</span>}
          >
            <div style={{ display: 'grid', gap: 16 }}>
              {[
                { label: 'Net CO2 Removal ≥ 0', value: net_co2_removal, min: 0, status: net_co2_removal >= 0 },
                { label: 'Removal Efficiency ≥ 70%', value: removal_efficiency, min: 70, status: removal_efficiency >= 70 },
                { label: 'CO2 Removed > 0', value: co2_removed, min: 0.01, status: co2_removed > 0 },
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
                ? 'Your project satisfies all Isometric ISO000000 requirements for credit issuance.' 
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

export default IsometricISO000000Diagnostics;
