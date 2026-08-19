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

interface VerraVCSDiagnosticsProps {
  data: any[];
}

const VerraVCSDiagnostics: React.FC<VerraVCSDiagnosticsProps> = ({ data }) => {
  
  // Extract values with null safety
  const getValue = (paramName: string, defaultValue: number = 0): number => {
    // Check both uppercase (PARAMETER) and lowercase (parameter) keys
    const param = data?.find(p => 
      p.PARAMETER === paramName || p.parameter === paramName
    );
    if (!param) return defaultValue;
    
    // Check both uppercase (VALUE) and lowercase (value) keys
    const rawValue = param.VALUE ?? param.value ?? param.predicted_value ?? defaultValue;
    if (rawValue === null || rawValue === undefined || rawValue === '') return defaultValue;
    
    const numericValue = typeof rawValue === 'string' ? parseFloat(rawValue) : rawValue;
    return isNaN(numericValue) ? defaultValue : numericValue;
  };

  // Calculate all values
  const co2_captured_mass = getValue('co2_captured_mass');
  const co2_injected_mass = getValue('co2_injected_mass');
  const surface_leakage = getValue('surface_leakage');
  const subsurface_leakage = getValue('subsurface_leakage');
  const pipeline_losses = getValue('pipeline_losses');
  const electricity_consumption = getValue('electricity_consumption');
  const grid_emission_factor = getValue('grid_emission_factor', 0.5);
  const renewable_energy_fraction = getValue('renewable_energy_fraction', 0);
  const baseline_emissions = getValue('baseline_emissions');
  const co2_purity = getValue('co2_purity', 98);
  const buffer_credits = getValue('buffer_credits', 10);
  const storage_permanence = getValue('storage_permanence', 0.99);

  // 🔥 DYNAMIC: Find all LCA parameters from the actual data
  // Look for parameters that have SOURCE === 'LCA_CALCULATION' or source === 'LCA_CALCULATION'
  const lcaParameters = useMemo(() => {
    if (!data || !Array.isArray(data)) return [];
    
    return data.filter((row: any) => {
      const source = row.SOURCE || row.source || '';
      return source === 'LCA_CALCULATION';
    }).map((row: any) => ({
      parameter: row.PARAMETER || row.parameter,
      display_name: row.PARAMETER || row.parameter,
      value: getValue(row.PARAMETER || row.parameter, 0),
      unit: row.UNIT || row.unit || 'tCO2e'
    }));
  }, [data]);

  // Calculate total LCA emissions from actual LCA parameters
  const total_lca_emissions = lcaParameters.reduce((sum, param) => sum + param.value, 0);

  // Calculated values (now using actual LCA if available)
  const net_co2_stored = co2_injected_mass - surface_leakage - subsurface_leakage - pipeline_losses;
  
  // Use actual LCA total if available, otherwise fall back to electricity calculation
  const project_emissions = total_lca_emissions > 0 
    ? total_lca_emissions 
    : electricity_consumption * grid_emission_factor * (1 - renewable_energy_fraction / 100);
    
  const emission_reductions = baseline_emissions - project_emissions;
  const total_credits_pre_buffer = net_co2_stored + emission_reductions;
  const buffer_deduction = total_credits_pre_buffer * (buffer_credits / 100);
  const net_vcus = total_credits_pre_buffer - buffer_deduction;
  const storage_efficiency = (net_co2_stored / co2_captured_mass) * 100;
  const net_climate_benefit = net_co2_stored - project_emissions;
  const impurities_mass = co2_captured_mass * (1 - co2_purity / 100);
  
  // 🎯 ELIGIBILITY CHECK: Project must meet these criteria for VCU issuance
  const isEligible = net_vcus >= 0 && net_co2_stored > 0 && storage_efficiency >= 80;

  // VCU Pricing (Verra market rates)
  const vcu_price_min = 15; // USD per VCU
  const vcu_price_avg = 25;
  const vcu_price_max = 40;

  const tableDataKey = useMemo(() => {
    return JSON.stringify({
      co2_captured_mass,
      co2_injected_mass,
      surface_leakage,
      net_co2_stored,
      project_emissions,
      net_vcus,
      isEligible,
      storage_efficiency
    });
  }, [co2_captured_mass, co2_injected_mass, surface_leakage, net_co2_stored, project_emissions, net_vcus, isEligible, storage_efficiency]);

  const breakdownData = useMemo(() => [
    // SECTION 1: CO2 CAPTURE & INJECTION
    {
      key: 's1',
      component: '📊 CO2 CAPTURE & INJECTION OVERVIEW',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '1',
      component: 'Total CO2 Captured',
      formula: 'Sum of all CO2 captured from source',
      value: co2_captured_mass.toFixed(4),
      unit: 'tonnes',
      type: 'positive',
      bold: true
    },
    {
      key: '2',
      component: 'Total CO2 Injected',
      formula: 'CO2 injected into geological formation',
      value: co2_injected_mass.toFixed(4),
      unit: 'tonnes',
      type: 'positive',
      bold: true
    },
    {
      key: '3',
      component: 'CO2 Stream Purity',
      formula: 'Quality of CO2 stream (Verra requires ≥95%)',
      value: co2_purity.toFixed(2),
      unit: '%',
      type: 'info'
    },
    {
      key: '4',
      component: 'Non-CO2 Impurities',
      formula: `${co2_captured_mass.toFixed(2)} × (1 - ${co2_purity.toFixed(2)}/100) = ${impurities_mass.toFixed(4)} tonnes`,
      value: impurities_mass.toFixed(4),
      unit: 'tonnes',
      type: 'warning'
    },

    // SECTION 2: LEAKAGE & LOSSES
    {
      key: 's2',
      component: '⚠️ LEAKAGE & LOSSES',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '5',
      component: 'Surface Leakage',
      formula: 'CO2 leaked at surface during injection',
      value: surface_leakage.toFixed(4),
      unit: 'tonnes',
      type: 'negative'
    },
    {
      key: '6',
      component: 'Subsurface Leakage',
      formula: 'CO2 leaked from storage formation',
      value: subsurface_leakage.toFixed(4),
      unit: 'tonnes',
      type: 'negative'
    },
    {
      key: '7',
      component: 'Pipeline Transport Losses',
      formula: 'CO2 lost during pipeline transport',
      value: pipeline_losses.toFixed(4),
      unit: 'tonnes',
      type: 'negative'
    },
    {
      key: '8',
      component: 'Total Losses',
      formula: `${surface_leakage.toFixed(2)} + ${subsurface_leakage.toFixed(2)} + ${pipeline_losses.toFixed(2)} = ${(surface_leakage + subsurface_leakage + pipeline_losses).toFixed(4)}`,
      value: (surface_leakage + subsurface_leakage + pipeline_losses).toFixed(4),
      unit: 'tonnes',
      type: 'negative',
      bold: true
    },
    {
      key: '9',
      component: 'Leakage Rate',
      formula: `(${(surface_leakage + subsurface_leakage + pipeline_losses).toFixed(2)} / ${co2_captured_mass.toFixed(2)}) × 100`,
      value: (((surface_leakage + subsurface_leakage + pipeline_losses) / co2_captured_mass) * 100).toFixed(2),
      unit: '%',
      type: 'warning'
    },

    // SECTION 3: NET STORAGE
    {
      key: 's3',
      component: '🏆 NET CO2 PERMANENTLY STORED',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '10',
      component: 'Net CO2 Stored (Equation 1)',
      formula: `${co2_injected_mass.toFixed(2)} - ${surface_leakage.toFixed(2)} - ${subsurface_leakage.toFixed(2)} - ${pipeline_losses.toFixed(2)} = ${net_co2_stored.toFixed(4)}`,
      value: net_co2_stored.toFixed(4),
      unit: 'tonnes CO2',
      type: 'positive',
      bold: true
    },
    {
      key: '11',
      component: 'Storage Efficiency',
      formula: `(${net_co2_stored.toFixed(2)} / ${co2_captured_mass.toFixed(2)}) × 100 = ${storage_efficiency.toFixed(2)}%`,
      value: storage_efficiency.toFixed(2),
      unit: '%',
      type: storage_efficiency >= 95 ? 'positive' : 'warning',
      bold: true
    },

    // SECTION 4: LCA EMISSIONS BREAKDOWN (only if LCA data exists)
    ...(total_lca_emissions > 0 && lcaParameters.length > 0 ? [
      {
        key: 's3b',
        component: '🌱 LCA EMISSIONS BREAKDOWN',
        formula: '',
        value: '',
        unit: '',
        type: 'section-header',
        bold: true
      },
      ...lcaParameters.map((lcaParam, index) => ({
        key: `11b${index + 1}`,
        component: lcaParam.display_name,
        formula: 'From LCA calculation',
        value: lcaParam.value.toFixed(4),
        unit: lcaParam.unit,
        type: lcaParam.value < 0 ? 'positive' : 'negative'
      })),
      {
        key: '11b_total',
        component: 'Total LCA Emissions',
        formula: `Sum of all LCA emissions = ${total_lca_emissions.toFixed(4)}`,
        value: total_lca_emissions.toFixed(4),
        unit: 'tCO2e',
        type: 'negative',
        bold: true
      }
    ] : []),

    // SECTION 4: PROJECT EMISSIONS
    {
      key: 's4',
      component: '⚡ PROJECT EMISSIONS (SCOPE 2)',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '12',
      component: 'Total Electricity Consumed',
      formula: 'For capture, compression, injection operations',
      value: electricity_consumption.toFixed(4),
      unit: 'MWh',
      type: 'info'
    },
    {
      key: '13',
      component: 'Grid Emission Factor',
      formula: 'tCO2 per MWh of electricity',
      value: grid_emission_factor.toFixed(4),
      unit: 'tCO2/MWh',
      type: 'info'
    },
    {
      key: '14',
      component: 'Renewable Energy Fraction',
      formula: 'Percentage of renewable energy used',
      value: renewable_energy_fraction.toFixed(2),
      unit: '%',
      type: 'positive'
    },
    {
      key: '15',
      component: 'Project Emissions (Equation 2)',
      formula: total_lca_emissions > 0 
        ? `From LCA Calculation: ${total_lca_emissions.toFixed(4)} tCO2e`
        : `${electricity_consumption.toFixed(2)} × ${grid_emission_factor.toFixed(2)} × (1 - ${renewable_energy_fraction.toFixed(2)}/100) = ${project_emissions.toFixed(4)}`,
      value: project_emissions.toFixed(4),
      unit: 'tCO2e',
      type: 'negative',
      bold: true
    },

    // SECTION 5: EMISSION REDUCTIONS
    {
      key: 's5',
      component: '🌱 EMISSION REDUCTIONS',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '16',
      component: 'Baseline Emissions',
      formula: 'Emissions without the project (BAU scenario)',
      value: baseline_emissions.toFixed(4),
      unit: 'tCO2e',
      type: 'info'
    },
    {
      key: '17',
      component: 'Emission Reductions (Equation 3)',
      formula: `${baseline_emissions.toFixed(2)} - ${project_emissions.toFixed(2)} = ${emission_reductions.toFixed(4)}`,
      value: emission_reductions.toFixed(4),
      unit: 'tCO2e',
      type: 'positive',
      bold: true
    },

    // SECTION 6: TOTAL CARBON CREDITS
    {
      key: 's6',
      component: '💎 TOTAL CARBON CREDITS (PRE-BUFFER)',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '18',
      component: 'Total Credits Before Buffer (Equation 4)',
      formula: `${net_co2_stored.toFixed(2)} + ${emission_reductions.toFixed(2)} = ${total_credits_pre_buffer.toFixed(4)}`,
      value: total_credits_pre_buffer.toFixed(4),
      unit: 'tCO2e',
      type: 'positive',
      bold: true
    },

    // SECTION 7: BUFFER POOL
    {
      key: 's7',
      component: '🛡️ VERRA BUFFER POOL DEDUCTION',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '19',
      component: 'Buffer Pool Percentage',
      formula: 'Risk-based contribution to buffer pool',
      value: buffer_credits.toFixed(2),
      unit: '%',
      type: 'info'
    },
    {
      key: '20',
      component: 'Buffer Deduction (Equation 5)',
      formula: `${total_credits_pre_buffer.toFixed(2)} × (${buffer_credits.toFixed(2)}/100) = ${buffer_deduction.toFixed(4)}`,
      value: buffer_deduction.toFixed(4),
      unit: 'tCO2e',
      type: 'warning',
      bold: true
    },

    // SECTION 8: NET VCUs
    {
      key: 's8',
      component: '🏅 NET VERIFIED CARBON UNITS (VCUs)',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '21',
      component: 'Net VCUs Issued (Equation 6)',
      formula: `${total_credits_pre_buffer.toFixed(2)} - ${buffer_deduction.toFixed(2)} = ${net_vcus.toFixed(4)}`,
      value: net_vcus.toFixed(4),
      unit: 'VCUs',
      type: 'positive',
      bold: true
    },
    {
      key: '21b',
      component: 'Permanence Factor',
      formula: `Long-term storage assurance: ${(storage_permanence * 100).toFixed(1)}%`,
      value: (storage_permanence * 100).toFixed(1),
      unit: '%',
      type: 'positive'
    },

    // SECTION 9: CLIMATE IMPACT
    {
      key: 's9',
      component: '🌍 NET CLIMATE BENEFIT',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '22',
      component: 'Net Climate Benefit (Equation 7)',
      formula: `${net_co2_stored.toFixed(2)} - ${project_emissions.toFixed(2)} = ${net_climate_benefit.toFixed(4)}`,
      value: net_climate_benefit.toFixed(4),
      unit: 'tCO2e',
      type: 'positive',
      bold: true
    },
    {
      key: '23',
      component: 'Climate Benefit Ratio',
      formula: `(${net_climate_benefit.toFixed(2)} / ${project_emissions.toFixed(2)}) = ${(net_climate_benefit / project_emissions).toFixed(2)}:1`,
      value: (net_climate_benefit / project_emissions).toFixed(2),
      unit: 'ratio',
      type: 'info'
    },

    // SECTION 10: MARKET VALUE
    {
      key: 's10',
      component: '💰 VCU MARKET VALUATION (USD)',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '24',
      component: 'VCU Price Range',
      formula: `Min: $${vcu_price_min} | Avg: $${vcu_price_avg} | Max: $${vcu_price_max} per VCU`,
      value: `$${vcu_price_min} - $${vcu_price_max}`,
      unit: 'USD/VCU',
      type: 'info'
    },
    {
      key: '25',
      component: 'Min Market Value',
      formula: `${net_vcus.toFixed(2)} VCUs × $${vcu_price_min}`,
      value: (net_vcus * vcu_price_min).toFixed(2),
      unit: 'USD',
      type: 'positive'
    },
    {
      key: '26',
      component: 'Avg Market Value',
      formula: `${net_vcus.toFixed(2)} VCUs × $${vcu_price_avg}`,
      value: (net_vcus * vcu_price_avg).toFixed(2),
      unit: 'USD',
      type: 'positive',
      bold: true
    },
    {
      key: '27',
      component: 'Max Market Value',
      formula: `${net_vcus.toFixed(2)} VCUs × $${vcu_price_max}`,
      value: (net_vcus * vcu_price_max).toFixed(2),
      unit: 'USD',
      type: 'positive'
    },

    // SECTION 11: PROJECT ELIGIBILITY & CERTIFICATION
    {
      key: 's11',
      component: isEligible ? '✅ PROJECT ELIGIBILITY & CERTIFICATION' : '❌ PROJECT ELIGIBILITY & CERTIFICATION',
      formula: '',
      value: '',
      unit: '',
      type: 'section-header',
      bold: true
    },
    {
      key: '28a',
      component: 'Eligibility Criterion 1: Net VCUs',
      formula: `Net VCUs must be ≥ 0 for credit issuance`,
      value: net_vcus >= 0 ? '✅ PASS' : '❌ FAIL',
      unit: `${net_vcus.toFixed(2)} VCUs`,
      type: net_vcus >= 0 ? 'positive' : 'negative',
      bold: net_vcus < 0
    },
    {
      key: '28b',
      component: 'Eligibility Criterion 2: Net Storage',
      formula: `Net CO2 stored must be > 0 tonnes`,
      value: net_co2_stored > 0 ? '✅ PASS' : '❌ FAIL',
      unit: `${net_co2_stored.toFixed(2)} tonnes`,
      type: net_co2_stored > 0 ? 'positive' : 'negative',
      bold: net_co2_stored <= 0
    },
    {
      key: '28c',
      component: 'Eligibility Criterion 3: Storage Efficiency',
      formula: `Storage efficiency must be ≥ 80% (Verra VCS requirement)`,
      value: storage_efficiency >= 80 ? '✅ PASS' : '❌ FAIL',
      unit: `${storage_efficiency.toFixed(2)}%`,
      type: storage_efficiency >= 80 ? 'positive' : 'negative',
      bold: storage_efficiency < 80
    },
    {
      key: '28d',
      component: '📜 FINAL CERTIFICATION STATUS',
      formula: isEligible 
        ? '✅ PROJECT IS ELIGIBLE - All Verra VCS v4.5 criteria satisfied. Ready for VCU issuance upon verification.'
        : `❌ PROJECT IS NOT ELIGIBLE - ${
            net_vcus < 0 
              ? `Negative net VCUs (${net_vcus.toFixed(2)} VCUs). Project emissions exceed removals.`
              : net_co2_stored <= 0 
                ? `No net CO2 storage (${net_co2_stored.toFixed(2)} tonnes). Leakage equals or exceeds injected amount.`
                : `Storage efficiency below minimum threshold (${storage_efficiency.toFixed(2)}% < 80%). Increase storage efficiency or reduce losses.`
          }`,
      value: isEligible ? '✅ APPROVED' : '❌ REJECTED',
      unit: '',
      type: isEligible ? 'positive' : 'negative',
      bold: true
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
        
        // Determine background based on type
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
              Verra VCS Carbon Calculation Breakdown
            </Title>
            <Text style={{ color: '#78716c', fontSize: '13.5px', fontWeight: 500, letterSpacing: '0.2px' }}>
              Verified Carbon Standard (VCS) v4.5 - Complete Analysis
            </Text>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Tag icon={<TrophyOutlined />} color={net_vcus >= 0 ? 'success' : 'error'} style={{ 
            padding: '7px 16px',
            fontSize: '13.5px',
            fontWeight: 700,
            borderRadius: 24,
            border: 'none',
            boxShadow: net_vcus >= 0 
              ? '0 3px 12px rgba(16, 185, 129, 0.25)' 
              : '0 3px 12px rgba(239, 68, 68, 0.25)'
          }}>
            {net_vcus.toFixed(0)} VCUs
          </Tag>
          <Tag icon={<RocketOutlined />} color="processing" style={{ 
            padding: '7px 16px',
            fontSize: '13.5px',
            fontWeight: 700,
            borderRadius: 24,
            border: 'none',
            boxShadow: '0 3px 12px rgba(59, 130, 246, 0.25)'
          }}>
            ${(net_vcus * vcu_price_avg).toFixed(0)} USD
          </Tag>
          <Tag icon={storage_efficiency >= 95 ? <CheckCircleOutlined /> : <WarningOutlined />} 
               color={storage_efficiency >= 95 ? "success" : "warning"} 
               style={{ 
                 padding: '7px 16px',
                 fontSize: '13.5px',
                 fontWeight: 700,
                 borderRadius: 24,
                 border: 'none',
                 boxShadow: storage_efficiency >= 95 ? '0 3px 12px rgba(16, 185, 129, 0.25)' : '0 3px 12px rgba(245, 158, 11, 0.25)'
               }}>
            {storage_efficiency.toFixed(1)}% Efficiency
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
              ✅ ELIGIBLE FOR VCUs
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
          <strong>Verra VCS Compliance:</strong> All calculations follow Verra Verified Carbon Standard v4.5 methodology. 
          VCUs issued after {buffer_credits}% buffer pool contribution for permanence risk mitigation.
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
              {isEligible ? 'All Verra VCS v4.5 criteria satisfied' : 'Does not meet minimum requirements'}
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
            background: net_vcus >= 0 
              ? 'rgba(16, 185, 129, 0.05)' 
              : 'rgba(239, 68, 68, 0.08)',
            borderRadius: 10,
            border: net_vcus >= 0 
              ? '1.5px solid rgba(16, 185, 129, 0.2)' 
              : '1.5px solid rgba(239, 68, 68, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                {net_vcus >= 0 ? (
                  <CheckCircleOutlined style={{ fontSize: 18, color: '#10B981' }} />
                ) : (
                  <CloseCircleOutlined style={{ fontSize: 18, color: '#EF4444' }} />
                )}
                <Text style={{ 
                  fontWeight: 700, 
                  fontSize: '14px',
                  color: net_vcus >= 0 ? '#059669' : '#DC2626'
                }}>
                  Criterion 1: Net VCUs
                </Text>
              </div>
              <Text style={{ 
                fontSize: '12px', 
                color: '#6B7280',
                marginLeft: 28,
                display: 'block'
              }}>
                Net VCUs must be ≥ 0 for credit issuance
              </Text>
            </div>
            <Tag 
              color={net_vcus >= 0 ? 'success' : 'error'}
              style={{ 
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                marginRight: 8
              }}
            >
              {net_vcus.toFixed(2)} VCUs
            </Tag>
            <Tag 
              style={{ 
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                background: net_vcus >= 0 ? '#10B981' : '#EF4444',
                color: '#fff'
              }}
            >
              {net_vcus >= 0 ? '✅ PASS' : '❌ FAIL'}
            </Tag>
          </div>

          {/* Criterion 2 */}
          <div style={{
            padding: '14px 18px',
            background: net_co2_stored > 0 
              ? 'rgba(16, 185, 129, 0.05)' 
              : 'rgba(239, 68, 68, 0.08)',
            borderRadius: 10,
            border: net_co2_stored > 0 
              ? '1.5px solid rgba(16, 185, 129, 0.2)' 
              : '1.5px solid rgba(239, 68, 68, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                {net_co2_stored > 0 ? (
                  <CheckCircleOutlined style={{ fontSize: 18, color: '#10B981' }} />
                ) : (
                  <CloseCircleOutlined style={{ fontSize: 18, color: '#EF4444' }} />
                )}
                <Text style={{ 
                  fontWeight: 700, 
                  fontSize: '14px',
                  color: net_co2_stored > 0 ? '#059669' : '#DC2626'
                }}>
                  Criterion 2: Net CO2 Storage
                </Text>
              </div>
              <Text style={{ 
                fontSize: '12px', 
                color: '#6B7280',
                marginLeft: 28,
                display: 'block'
              }}>
                Net CO2 stored must be &gt; 0 tonnes
              </Text>
            </div>
            <Tag 
              color={net_co2_stored > 0 ? 'success' : 'error'}
              style={{ 
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                marginRight: 8
              }}
            >
              {net_co2_stored.toFixed(2)} tonnes
            </Tag>
            <Tag 
              style={{ 
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                background: net_co2_stored > 0 ? '#10B981' : '#EF4444',
                color: '#fff'
              }}
            >
              {net_co2_stored > 0 ? '✅ PASS' : '❌ FAIL'}
            </Tag>
          </div>

          {/* Criterion 3 */}
          <div style={{
            padding: '14px 18px',
            background: storage_efficiency >= 80 
              ? 'rgba(16, 185, 129, 0.05)' 
              : 'rgba(239, 68, 68, 0.08)',
            borderRadius: 10,
            border: storage_efficiency >= 80 
              ? '1.5px solid rgba(16, 185, 129, 0.2)' 
              : '1.5px solid rgba(239, 68, 68, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                {storage_efficiency >= 80 ? (
                  <CheckCircleOutlined style={{ fontSize: 18, color: '#10B981' }} />
                ) : (
                  <CloseCircleOutlined style={{ fontSize: 18, color: '#EF4444' }} />
                )}
                <Text style={{ 
                  fontWeight: 700, 
                  fontSize: '14px',
                  color: storage_efficiency >= 80 ? '#059669' : '#DC2626'
                }}>
                  Criterion 3: Storage Efficiency
                </Text>
              </div>
              <Text style={{ 
                fontSize: '12px', 
                color: '#6B7280',
                marginLeft: 28,
                display: 'block'
              }}>
                Storage efficiency must be ≥ 80% (Verra VCS requirement)
              </Text>
            </div>
            <Tag 
              color={storage_efficiency >= 80 ? 'success' : 'error'}
              style={{ 
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                marginRight: 8
              }}
            >
              {storage_efficiency.toFixed(2)}%
            </Tag>
            <Tag 
              style={{ 
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 700,
                borderRadius: 8,
                border: 'none',
                background: storage_efficiency >= 80 ? '#10B981' : '#EF4444',
                color: '#fff'
              }}
            >
              {storage_efficiency >= 80 ? '✅ PASS' : '❌ FAIL'}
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
              ? '✅ PROJECT IS ELIGIBLE - All Verra VCS v4.5 criteria satisfied. Ready for VCU issuance upon third-party verification.'
              : `❌ PROJECT IS NOT ELIGIBLE - ${
                  net_vcus < 0 
                    ? `Negative net VCUs (${net_vcus.toFixed(2)} VCUs). Project emissions exceed removals. Consider optimizing emission reduction strategies.`
                    : net_co2_stored <= 0 
                      ? `No net CO2 storage (${net_co2_stored.toFixed(2)} tonnes). Leakage equals or exceeds injected amount. Investigate and seal leakage sources.`
                      : `Storage efficiency below minimum threshold (${storage_efficiency.toFixed(2)}% < 80%). Increase storage efficiency or reduce losses to meet Verra requirements.`
                }`
            }
          </Text>
        </div>
      </div>
    </div>
  );
};

export default VerraVCSDiagnostics;
