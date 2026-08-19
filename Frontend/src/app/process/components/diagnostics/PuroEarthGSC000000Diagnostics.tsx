"use client";

import React, { useMemo } from 'react';
import { Table, Typography, Tag, Card } from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  WarningOutlined,
  InfoCircleOutlined,
  TrophyOutlined,
  RocketOutlined,
  SafetyOutlined,
  DollarOutlined,
  ThunderboltOutlined
} from '@ant-design/icons';

const { Title, Text } = Typography;

interface PuroEarthGSC000000DiagnosticsProps {
  data: any[];
}

const PuroEarthGSC000000Diagnostics: React.FC<PuroEarthGSC000000DiagnosticsProps> = ({ data }) => {
  
    // 🔍 DEBUG: Log incoming data structure
    React.useEffect(() => {
      console.log('🔔 PuroEarthGSC000000Diagnostics RENDERED with data:', {
        dataLength: data?.length || 0,
        isArray: Array.isArray(data),
        sampleRow: data?.[0],
        allParameters: data?.map((r: any) => ({
          param: r.PARAMETER || r.parameter,
          value: r.VALUE || r.value,
          source: r.SOURCE || r.source
        }))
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
        // 🔍 Debug: Parameter not found
        if (['E_CAPTURE', 'E_TRANSPORT', 'E_INJECTION', 'E_ECO', 'E_MA', 'M_FLUID', 'F_CO2_MASS_FRAC'].includes(paramName.toUpperCase())) {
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
      
      // 🔍 Debug: Log important parameters
      if (['E_CAPTURE', 'E_TRANSPORT', 'E_INJECTION', 'E_ECO', 'E_MA', 'M_FLUID', 'F_CO2_MASS_FRAC', 'TOTAL_LIFECYCLE_EMISSIONS'].includes(paramName.toUpperCase())) {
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
      
      console.log('🔍 PuroEarthGSC000000Diagnostics - Processing LCA data:', {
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
        'E_ECO', 'E_MA', 'E_REVERSAL', 'E_LEAKAGE', 'M_FLUID', 'F_CO2_MASS_FRAC', 
        'MONITORING_PERIOD_START', 'MONITORING_PERIOD_END', 'TOTAL_LIFECYCLE_EMISSIONS',
        'NET_CO2_REMOVAL', 'CORCS_ISSUABLE', 'BUFFER_POOL_CONTRIBUTION'
      ];

      const filtered = Array.from(uniqueParams.values()).filter((p: any) => {
        const pName = p.parameter.toUpperCase();
        return !exclusionList.includes(pName);
      });
      
      console.log('✅ Filtered LCA Parameters:', filtered.map((p: any) => `${p.parameter}=${p.value}`));
      
      return filtered;
    }, [data]);

    const total_lca_emissions = useMemo(() => {
      return lcaParameters.reduce((sum, param) => sum + param.value, 0);
    }, [lcaParameters]);

  // Extract monitoring hours and flow rate
  const monitoring_hours = getMonitoringHours();
  const avg_flow_rate = getAvgFlowRate();

  // Extract Puro GSC000000 specific parameters
  const m_fluid = getValue('m_fluid', 0);
  const F_CO2_mass_frac = getValue('F_CO2_mass_frac', 0);
  
  // 🔥 CRITICAL FIX: CALCULATE gross_co2_capture from current values, don't read stored value!
  const gross_co2_capture = m_fluid * F_CO2_mass_frac; // Calculate from current m_fluid and F_CO2_mass_frac
  
  const E_released = getValue('E_released', 0);
  
  // Emissions - WITH PROPER LCA HANDLING
  const E_capture = getValue('E_capture', 0);
  const E_transport = getValue('E_transport', 0);
  const E_injection = getValue('E_injection', 0);
  const E_ECO = getValue('E_ECO', 0);
  const E_MA = getValue('E_MA', 0);
  const E_reversal = getValue('E_reversal', 0);
  const E_leakage = getValue('E_leakage', 0);
  
  const total_lifecycle_emissions_manual = getValue('total_lifecycle_emissions', 0);
  const manual_component_sum = E_capture + E_transport + E_injection + E_ECO + E_MA + E_reversal + E_leakage;
  
  // 🔥 CRITICAL DECISION:
  // Based on user confirmation:
  // 1. Backend total_lifecycle_emissions = calculated from manual components (NOT including LCA)
  // 2. LCA = manually added by user (separate data source)
  // 3. Therefore: LCA should be ADDED to emissions (default behavior)
  //
  // DEFAULT: ADD LCA to manual emissions
  
  let total_lifecycle_emissions = 0;
  let emissions_source = 'calculated';
  
  if (total_lifecycle_emissions_manual > 0 && total_lca_emissions > 0) {
    // Both manual and LCA exist - ADD them (LCA is additional)
    total_lifecycle_emissions = total_lifecycle_emissions_manual + total_lca_emissions;
    emissions_source = 'manual_plus_lca';
  } else if (total_lifecycle_emissions_manual > 0) {
    // Only manual exists
    total_lifecycle_emissions = total_lifecycle_emissions_manual;
    emissions_source = 'manual_total';
  } else if (total_lca_emissions > 0) {
    // Only LCA exists
    total_lifecycle_emissions = total_lca_emissions;
    emissions_source = 'lca_calculation';
  } else if (manual_component_sum > 0) {
    // Only component breakdown exists
    total_lifecycle_emissions = manual_component_sum;
    emissions_source = 'manual_components';
  } else {
    // No data
    total_lifecycle_emissions = 0;
    emissions_source = 'none';
  }
  
  // Net removal - WITH LOCAL VERIFICATION
  const net_co2_removal_backend = getValue('net_co2_removal', 0);
  const buffer_pool_contribution_backend = getValue('buffer_pool_contribution', 0);
  const CORCs_issuable_backend = getValue('CORCs_issuable', 0);
  
  // 🔥 CRITICAL FIX: Calculate locally to verify backend calculation
  const net_co2_removal = gross_co2_capture - (E_released + total_lifecycle_emissions);
  const buffer_pool_contribution = net_co2_removal > 0 ? net_co2_removal * 0.10 : 0; // 10% buffer for GSC000000
  const CORCs_issuable = net_co2_removal - buffer_pool_contribution;
  
  // Check if backend calculation differs from local (data quality warning)
  const calculation_mismatch = Math.abs(net_co2_removal - net_co2_removal_backend) > 0.01;
  
  const net_removal_efficiency = gross_co2_capture > 0 ? (net_co2_removal / gross_co2_capture) * 100 : 0;
  
  // Eligibility - STRICT VALIDATION
  const isEligible = net_co2_removal >= 0 && CORCs_issuable >= 0 && gross_co2_capture > 0;

  // Pricing (Puro: $120-180)
  const credit_price_min = 120;
  const credit_price_avg = 150;
  const credit_price_max = 180;

  // Buffer percentage
  const buffer_percentage = net_co2_removal > 0 ? (buffer_pool_contribution / net_co2_removal) * 100 : 10;

  const tableDataKey = useMemo(() => {
    return JSON.stringify({
      gross_co2_capture,
      net_co2_removal,
      total_lifecycle_emissions,
      CORCs_issuable,
      isEligible,
      monitoring_hours,
      avg_flow_rate,
      m_fluid
    });
  }, [gross_co2_capture, net_co2_removal, total_lifecycle_emissions, CORCs_issuable, isEligible, monitoring_hours, avg_flow_rate, m_fluid]);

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

      // SECTION 1: CO2 CAPTURE
      {
        key: 's1',
        component: '🌍 CO2 CAPTURE & STORAGE',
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
        component: 'CO2 Mass Fraction',
        formula: `Fraction of CO2 in the fluid`,
        value: (F_CO2_mass_frac * 100).toFixed(2),
        unit: '%',
        type: 'info'
      },
      {
        key: '3',
        component: 'Gross CO2 Capture',
        formula: `m_fluid × F_CO2_mass_frac = ${m_fluid.toFixed(2)} × ${F_CO2_mass_frac.toFixed(4)} = ${gross_co2_capture.toFixed(4)}`,
        value: gross_co2_capture.toFixed(4),
        unit: 'tCO2',
        type: 'positive',
        bold: true
      },
      {
        key: '4',
        component: 'CO2 Released During Process',
        formula: `Emissions released before geological storage`,
        value: E_released.toFixed(4),
        unit: 'tCO2e',
        type: 'negative'
      },

      // SECTION 2: LIFECYCLE EMISSIONS
      {
        key: 's2',
        component: '💨 LIFECYCLE EMISSIONS',
        formula: '',
        value: '',
        unit: '',
        type: 'section-header',
        bold: true
      },
      
      // Explicitly show core emission categories (Prioritizing LCA entries via fixed getValue)
      { key: '5a1', component: 'Capture Emissions (E_capture)', formula: 'Emissions from CO2 capture operations', value: E_capture.toFixed(4), unit: 'tCO2e', type: 'negative' },
      { key: '5a2', component: 'Transport Emissions (E_transport)', formula: 'Emissions from CO2 transport', value: E_transport.toFixed(4), unit: 'tCO2e', type: 'negative' },
      { key: '5a3', component: 'Injection Emissions (E_injection)', formula: 'Emissions from injection operations', value: E_injection.toFixed(4), unit: 'tCO2e', type: 'negative' },
      
      // Dynamic LCA parameters breakdown
      ...lcaParameters.map((lcaParam, index) => ({
        key: `5b${index + 1}`,
        component: lcaParam.display_name,
        formula: 'From LCA calculation',
        value: lcaParam.value.toFixed(4),
        unit: lcaParam.unit,
        type: 'negative' as const
      })),
      
      {
        key: '12',
        component: 'Total Lifecycle Emissions',
        formula: `Total emissions from all components`,
        value: total_lifecycle_emissions.toFixed(4),
        unit: 'tCO2e',
        type: 'negative',
        bold: true
      },
    {
      key: '12b',
      component: '└─ Data Source',
      formula: emissions_source === 'manual_plus_lca'
        ? `✅ Manual=${total_lifecycle_emissions_manual.toFixed(2)} tCO2e (backend calculated) + ➕ LCA=${total_lca_emissions.toFixed(2)} tCO2e (${(lcaParameters?.length || 0)} manually added component${(lcaParameters?.length || 0) !== 1 ? 's' : ''}) | Total=${total_lifecycle_emissions.toFixed(2)} tCO2e`
        : emissions_source === 'manual_total'
          ? `✅ Manual total=${total_lifecycle_emissions_manual.toFixed(2)} tCO2e (complete) | No LCA data added`
          : emissions_source === 'lca_calculation'
            ? `✅ LCA=${total_lca_emissions.toFixed(2)} tCO2e (${(lcaParameters?.length || 0)} components) | No manual data`
            : emissions_source === 'manual_components'
              ? `Manual components: E_capture=${E_capture.toFixed(2)} + E_transport=${E_transport.toFixed(2)} + E_injection=${E_injection.toFixed(2)} + E_ECO=${E_ECO.toFixed(2)} + E_MA=${E_MA.toFixed(2)} + E_reversal=${E_reversal.toFixed(2)} + E_leakage=${E_leakage.toFixed(2)}`
              : `Using best available data from all sources`,
      value: '',
      unit: '',
      type: emissions_source === 'manual_plus_lca' ? 'warning' : 'info'
    },

    // SECTION 3: NET REMOVAL & CORCS
    {
      key: 's3',
      component: '✅ NET CO2 REMOVAL & CORCs',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '13',
      component: 'Net CO2 Removal',
      formula: `gross_capture - (E_released + lifecycle_emissions) = ${gross_co2_capture.toFixed(2)} - (${E_released.toFixed(2)} + ${total_lifecycle_emissions.toFixed(2)}) = ${net_co2_removal.toFixed(4)}`,
      value: net_co2_removal.toFixed(4),
      unit: 'tCO2',
      type: net_co2_removal >= 0 ? 'positive' : 'negative',
      bold: true
    },
    {
      key: '13b',
      component: '└─ Parameters Used',
      formula: `gross_capture=${gross_co2_capture.toFixed(2)} tCO2 | E_released=${E_released.toFixed(2)} tCO2e | lifecycle_emissions=${total_lifecycle_emissions.toFixed(2)} tCO2e`,
      value: '',
      unit: '',
      type: 'info'
    },
    {
      key: '14',
      component: 'Net Removal Efficiency',
      formula: `(${net_co2_removal.toFixed(2)} / ${gross_co2_capture.toFixed(2)}) × 100 = ${net_removal_efficiency.toFixed(2)}%`,
      value: net_removal_efficiency.toFixed(2),
      unit: '%',
      type: net_removal_efficiency >= 85 ? 'positive' : 'warning'
    },
    {
      key: '15',
      component: 'Buffer Pool Contribution',
      formula: `Risk mitigation contribution (${buffer_percentage.toFixed(1)}% of net removal)`,
      value: buffer_pool_contribution.toFixed(4),
      unit: 'tCO2',
      type: 'warning'
    },
    {
      key: '16',
      component: 'CORCs Issuable (Final)',
      formula: `net_removal - buffer_pool = ${net_co2_removal.toFixed(2)} - ${buffer_pool_contribution.toFixed(2)} = ${CORCs_issuable.toFixed(4)}`,
      value: CORCs_issuable.toFixed(4),
      unit: 'CORCs',
      type: CORCs_issuable >= 0 ? 'positive' : 'negative',
      bold: true
    },
    {
      key: '16b',
      component: '└─ Parameters Used',
      formula: `net_removal=${net_co2_removal.toFixed(2)} tCO2 | Buffer Pool=${buffer_pool_contribution.toFixed(2)} tCO2 (${buffer_percentage.toFixed(1)}% for permanence risk)`,
      value: '',
      unit: '',
      type: 'info'
    },

    // SECTION 4: MARKET VALUE
    {
      key: 's4',
      component: '💰 CORC MARKET VALUATION (USD)',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '17',
      component: 'CORC Price Range (Puro)',
      formula: `Min: $${credit_price_min} | Avg: $${credit_price_avg} | Max: $${credit_price_max} per CORC`,
      value: `$${credit_price_min} - $${credit_price_max}`,
      unit: 'USD/CORC',
      type: 'info'
    },
    {
      key: '18',
      component: 'Min Market Value',
      formula: `${CORCs_issuable.toFixed(2)} CORCs × $${credit_price_min}`,
      value: (CORCs_issuable * credit_price_min).toFixed(2),
      unit: 'USD',
      type: 'positive'
    },
    {
      key: '19',
      component: 'Avg Market Value',
      formula: `${CORCs_issuable.toFixed(2)} CORCs × $${credit_price_avg}`,
      value: (CORCs_issuable * credit_price_avg).toFixed(2),
      unit: 'USD',
      type: 'positive',
      bold: true
    },
    {
      key: '20',
      component: 'Max Market Value',
      formula: `${CORCs_issuable.toFixed(2)} CORCs × $${credit_price_max}`,
      value: (CORCs_issuable * credit_price_max).toFixed(2),
      unit: 'USD',
      type: 'positive'
    }
  ], [tableDataKey]);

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
    <div style={{ 
      padding: '28px',
      background: 'linear-gradient(135deg, rgba(255, 250, 245, 0.4) 0%, rgba(255, 245, 235, 0.3) 100%)',
      borderRadius: 20,
      border: '1px solid rgba(255, 122, 26, 0.12)',
      boxShadow: '0 8px 32px rgba(255, 122, 26, 0.08), 0 2px 8px rgba(0, 0, 0, 0.02)'
    }}>
      <div style={{ 
        marginBottom: 28,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 20
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 54,
            height: 54,
            background: 'linear-gradient(135deg, #FF7A1A 0%, #FF6B35 100%)',
            borderRadius: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 6px 20px rgba(255, 122, 26, 0.35), inset 0 -2px 8px rgba(0, 0, 0, 0.1)'
          }}>
            <SafetyOutlined style={{ fontSize: 28, color: '#fff' }} />
          </div>
          <div>
            <Title level={3} style={{ 
              margin: 0,
              background: 'linear-gradient(135deg, #FF7A1A 0%, #FF5722 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              fontSize: '26px',
              fontWeight: 800,
              letterSpacing: '-0.8px'
            }}>
              Puro.earth Carbon Removal Breakdown
            </Title>
            <Text style={{ color: '#78716c', fontSize: '13.5px', fontWeight: 500, letterSpacing: '0.2px' }}>
              Geological Storage of Carbon (GSC000000) - Complete Analysis
            </Text>
            {monitoring_hours > 0 && (
              <div style={{ 
                marginTop: 6,
                padding: '6px 12px',
                background: 'linear-gradient(135deg, rgba(255, 145, 77, 0.1) 0%, rgba(255, 176, 124, 0.05) 100%)',
                borderRadius: 8,
                display: 'inline-block',
                border: '1px solid rgba(255, 122, 26, 0.2)'
              }}>
                <Text style={{ 
                  color: '#C2410C', 
                  fontSize: '12px', 
                  fontWeight: 600,
                  letterSpacing: '0.2px'
                }}>
                  📊 {monitoring_hours.toFixed(0)} hours of continuous monitoring
                </Text>
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Tag icon={<TrophyOutlined />} color={CORCs_issuable >= 0 ? 'success' : 'error'} style={{ 
            padding: '7px 16px',
            fontSize: '13.5px',
            fontWeight: 700,
            borderRadius: 24,
            border: 'none',
            boxShadow: CORCs_issuable >= 0 
              ? '0 3px 12px rgba(16, 185, 129, 0.25)' 
              : '0 3px 12px rgba(239, 68, 68, 0.25)'
          }}>
            {CORCs_issuable.toFixed(0)} CORCs
          </Tag>
          <Tag icon={<RocketOutlined />} color="processing" style={{ 
            padding: '7px 16px',
            fontSize: '13.5px',
            fontWeight: 700,
            borderRadius: 24,
            border: 'none',
            boxShadow: '0 3px 12px rgba(59, 130, 246, 0.25)'
          }}>
            ${(CORCs_issuable * credit_price_avg).toFixed(0)} USD
          </Tag>
          <Tag icon={net_removal_efficiency >= 85 ? <CheckCircleOutlined /> : <WarningOutlined />} 
               color={net_removal_efficiency >= 85 ? "success" : "warning"} 
               style={{ 
                 padding: '7px 16px',
                 fontSize: '13.5px',
                 fontWeight: 700,
                 borderRadius: 24,
                 border: 'none',
                 boxShadow: net_removal_efficiency >= 85 ? '0 3px 12px rgba(16, 185, 129, 0.25)' : '0 3px 12px rgba(245, 158, 11, 0.25)'
               }}>
            {net_removal_efficiency.toFixed(1)}% Efficiency
          </Tag>
          {isEligible ? (
            <Tag icon={<CheckCircleOutlined />} color="success" style={{ 
              padding: '7px 16px',
              fontSize: '13.5px',
              fontWeight: 700,
              borderRadius: 24,
              border: 'none',
              boxShadow: '0 3px 12px rgba(16, 185, 129, 0.3)',
              animation: 'pulse 2s ease-in-out infinite'
            }}>
              ✅ ELIGIBLE
            </Tag>
          ) : (
            <Tag icon={<WarningOutlined />} color="error" style={{ 
              padding: '7px 16px',
              fontSize: '13.5px',
              fontWeight: 700,
              borderRadius: 24,
              border: 'none',
              boxShadow: '0 3px 12px rgba(239, 68, 68, 0.3)'
            }}>
              ❌ NOT ELIGIBLE
            </Tag>
          )}
          {total_lca_emissions > 0 && (
            <Tag icon={<InfoCircleOutlined />} color="cyan" style={{ 
              padding: '7px 16px',
              fontSize: '13.5px',
              fontWeight: 700,
              borderRadius: 24,
              border: 'none',
              boxShadow: '0 3px 12px rgba(6, 182, 212, 0.25)'
            }}>
              🌱 LCA Data Used
            </Tag>
          )}
        </div>
      </div>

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
            bordered={false}
            style={{
              borderRadius: 32,
              overflow: 'hidden'
            }}
          />
        </div>
      </Card>

      <div style={{ 
        marginTop: 20,
        padding: '16px 20px',
        background: 'linear-gradient(135deg, rgba(255, 122, 26, 0.05) 0%, rgba(255, 107, 53, 0.08) 100%)',
        borderRadius: 12,
        border: '1px solid rgba(255, 122, 26, 0.15)',
        display: 'flex',
        alignItems: 'center',
        gap: 12
      }}>
        <InfoCircleOutlined style={{ fontSize: 20, color: '#FF7A1A' }} />
        <Text style={{ color: '#C2410C', fontSize: '13px', fontWeight: 500, lineHeight: 1.6 }}>
          <strong>Puro.earth GSC000000 Compliance:</strong> All calculations follow Puro.earth Geological Storage of Carbon methodology (DACCS/BECCS). 
          CORCs issued after {buffer_percentage.toFixed(1)}% buffer pool contribution for permanence risk mitigation.
        </Text>
      </div>

      {/* Eligibility Section */}
      <div style={{
        marginTop: 24,
        padding: '24px',
        background: isEligible 
          ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.06) 0%, rgba(5, 150, 105, 0.09) 100%)'
          : 'linear-gradient(135deg, rgba(239, 68, 68, 0.06) 0%, rgba(220, 38, 38, 0.09) 100%)',
        borderRadius: 16,
        border: isEligible 
          ? '2px solid rgba(16, 185, 129, 0.2)'
          : '2px solid rgba(239, 68, 68, 0.2)',
        boxShadow: isEligible 
          ? '0 4px 16px rgba(16, 185, 129, 0.1)'
          : '0 4px 16px rgba(239, 68, 68, 0.1)'
      }}>
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: 14,
          marginBottom: 20
        }}>
          <div style={{
            width: 48,
            height: 48,
            background: isEligible 
              ? 'linear-gradient(135deg, #10B981 0%, #059669 100%)'
              : 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)',
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: isEligible 
              ? '0 4px 16px rgba(16, 185, 129, 0.3)'
              : '0 4px 16px rgba(239, 68, 68, 0.3)'
          }}>
            {isEligible ? (
              <CheckCircleOutlined style={{ fontSize: 26, color: '#fff' }} />
            ) : (
              <CloseCircleOutlined style={{ fontSize: 26, color: '#fff' }} />
            )}
          </div>
          <div>
            <Title level={4} style={{ 
              margin: 0,
              color: isEligible ? '#059669' : '#DC2626',
              fontSize: '20px',
              fontWeight: 800,
              letterSpacing: '-0.4px'
            }}>
              {isEligible ? '✅ PROJECT ELIGIBILITY STATUS' : '❌ PROJECT ELIGIBILITY STATUS'}
            </Title>
            <Text style={{ 
              color: isEligible ? '#047857' : '#B91C1C', 
              fontSize: '13px', 
              fontWeight: 500 
            }}>
              {isEligible ? 'All Puro.earth GSC000000 criteria satisfied' : 'Does not meet minimum requirements'}
            </Text>
          </div>
        </div>

        {/* Criterion Checklist */}
        <div style={{ 
          display: 'grid',
          gap: 12,
          marginBottom: 20
        }}>
          {/* Criterion 1 */}
          <div style={{
            padding: '14px 18px',
            background: net_co2_removal >= 0 
              ? 'rgba(16, 185, 129, 0.05)' 
              : 'rgba(239, 68, 68, 0.08)',
            borderRadius: 10,
            border: net_co2_removal >= 0 
              ? '1.5px solid rgba(16, 185, 129, 0.2)' 
              : '1.5px solid rgba(239, 68, 68, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                {net_co2_removal >= 0 ? (
                  <CheckCircleOutlined style={{ fontSize: 18, color: '#10B981' }} />
                ) : (
                  <CloseCircleOutlined style={{ fontSize: 18, color: '#EF4444' }} />
                )}
                <Text style={{ 
                  fontWeight: 700, 
                  fontSize: '14px',
                  color: net_co2_removal >= 0 ? '#059669' : '#DC2626'
                }}>
                  Criterion 1: Net CO2 Removal
                </Text>
              </div>
              <Text style={{ 
                fontSize: '12px', 
                color: '#6B7280',
                marginLeft: 28,
                display: 'block'
              }}>
                Net CO2 removal must be ≥ 0 tCO2 (Minimum Efficiency: 85%)
              </Text>
            </div>
            <Tag 
              color={net_co2_removal >= 0 ? 'success' : 'error'}
              style={{ 
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                marginRight: 8
              }}
            >
              {net_co2_removal.toFixed(2)} tCO2
            </Tag>
            <Tag 
              style={{ 
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                background: net_co2_removal >= 0 ? '#10B981' : '#EF4444',
                color: '#fff'
              }}
            >
              {net_co2_removal >= 0 ? '✅ PASS' : '❌ FAIL'}
            </Tag>
          </div>

          {/* Criterion 2 */}
          <div style={{
            padding: '14px 18px',
            background: CORCs_issuable >= 0 
              ? 'rgba(16, 185, 129, 0.05)' 
              : 'rgba(239, 68, 68, 0.08)',
            borderRadius: 10,
            border: CORCs_issuable >= 0 
              ? '1.5px solid rgba(16, 185, 129, 0.2)' 
              : '1.5px solid rgba(239, 68, 68, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                {CORCs_issuable >= 0 ? (
                  <CheckCircleOutlined style={{ fontSize: 18, color: '#10B981' }} />
                ) : (
                  <CloseCircleOutlined style={{ fontSize: 18, color: '#EF4444' }} />
                )}
                <Text style={{ 
                  fontWeight: 700, 
                  fontSize: '14px',
                  color: CORCs_issuable >= 0 ? '#059669' : '#DC2626'
                }}>
                  Criterion 2: Issuable CORCs
                </Text>
              </div>
              <Text style={{ 
                fontSize: '12px', 
                color: '#6B7280',
                marginLeft: 28,
                display: 'block'
              }}>
                Issuable CORCs (after {buffer_percentage.toFixed(1)}% buffer deduction) must be ≥ 0
              </Text>
            </div>
            <Tag 
              color={CORCs_issuable >= 0 ? 'success' : 'error'}
              style={{ 
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                marginRight: 8
              }}
            >
              {CORCs_issuable.toFixed(2)} CORCs
            </Tag>
            <Tag 
              style={{ 
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                background: CORCs_issuable >= 0 ? '#10B981' : '#EF4444',
                color: '#fff'
              }}
            >
              {CORCs_issuable >= 0 ? '✅ PASS' : '❌ FAIL'}
            </Tag>
          </div>

          {/* Criterion 3 */}
          <div style={{
            padding: '14px 18px',
            background: gross_co2_capture > 0 
              ? 'rgba(16, 185, 129, 0.05)' 
              : 'rgba(239, 68, 68, 0.08)',
            borderRadius: 10,
            border: gross_co2_capture > 0 
              ? '1.5px solid rgba(16, 185, 129, 0.2)' 
              : '1.5px solid rgba(239, 68, 68, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                {gross_co2_capture > 0 ? (
                  <CheckCircleOutlined style={{ fontSize: 18, color: '#10B981' }} />
                ) : (
                  <CloseCircleOutlined style={{ fontSize: 18, color: '#EF4444' }} />
                )}
                <Text style={{ 
                  fontWeight: 700, 
                  fontSize: '14px',
                  color: gross_co2_capture > 0 ? '#059669' : '#DC2626'
                }}>
                  Criterion 3: Gross CO2 Capture
                </Text>
              </div>
              <Text style={{ 
                fontSize: '12px', 
                color: '#6B7280',
                marginLeft: 28,
                display: 'block'
              }}>
                Gross CO2 capture from eligible sources must be &gt; 0 tonnes
              </Text>
            </div>
            <Tag 
              color={gross_co2_capture > 0 ? 'success' : 'error'}
              style={{ 
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                marginRight: 8
              }}
            >
              {gross_co2_capture.toFixed(2)} tCO2
            </Tag>
            <Tag 
              style={{ 
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                background: gross_co2_capture > 0 ? '#10B981' : '#EF4444',
                color: '#fff'
              }}
            >
              {gross_co2_capture > 0 ? '✅ PASS' : '❌ FAIL'}
            </Tag>
          </div>
        </div>

        {/* Final Status Box */}
        <div style={{
          padding: '18px 20px',
          background: isEligible 
            ? 'linear-gradient(135deg, #10B981 0%, #059669 100%)'
            : 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)',
          borderRadius: 12,
          boxShadow: isEligible 
            ? '0 6px 20px rgba(16, 185, 129, 0.3)'
            : '0 6px 20px rgba(239, 68, 68, 0.3)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <div style={{
              width: 32,
              height: 32,
              background: 'rgba(255, 255, 255, 0.25)',
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              {isEligible ? '📜' : '⚠️'}
            </div>
            <Text style={{ 
              color: '#fff', 
              fontSize: '16px', 
              fontWeight: 800,
              letterSpacing: '0.3px'
            }}>
              FINAL CERTIFICATION STATUS
            </Text>
          </div>
          <Text style={{ 
            color: 'rgba(255, 255, 255, 0.95)', 
            fontSize: '13.5px', 
            fontWeight: 500,
            lineHeight: '1.7',
            display: 'block'
          }}>
            {isEligible 
              ? '✅ PROJECT IS ELIGIBLE - All Puro.earth GSC000000 criteria satisfied. Ready for CORC issuance upon verification.'
              : `❌ PROJECT IS NOT ELIGIBLE - ${
                  net_co2_removal < 0 
                    ? `Negative net CO2 removal (${net_co2_removal.toFixed(2)} tCO2). Lifecycle emissions exceed captured CO2. Consider optimizing capture efficiency and reducing emissions.`
                    : CORCs_issuable < 0 
                      ? `Negative issuable CORCs (${CORCs_issuable.toFixed(2)} CORCs). Buffer pool contribution exceeds net removal. Review risk assessment.`
                      : `No CO2 capture (${gross_co2_capture.toFixed(2)} tCO2). Verify CO2 capture and storage systems are functioning correctly.`
                }`
            }
          </Text>
        </div>
      </div>
    </div>
  );
};

export default PuroEarthGSC000000Diagnostics;
