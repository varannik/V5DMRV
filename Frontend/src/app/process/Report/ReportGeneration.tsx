import React, { useEffect, useState, useCallback } from 'react';
import { useAppContext } from "@/context/AppContext";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { FileText, Download, AlertTriangle, CheckCircle, Info, Calendar, Award, TrendingUp, Database, Target, Shield, Leaf, FlaskConical, Activity, FileCheck, Gauge, Send } from 'lucide-react';
import { getreportgeneration } from "@/app/services/api/report";
import { CalculateEngine } from "@/app/services/api/calculateEngine";
import { message, Table, Progress, Spin, Modal } from "antd";
import { API_BASE_URL } from "@/app/services/schema";
import { exportReportToPDF } from "@/app/utils/reportPdfExport";
import { getManualInput } from "@/app/services/api/uploadCSV";
import { CheckSquareOutlined, CloseSquareOutlined, MinusSquareOutlined, ReloadOutlined, DatabaseOutlined, SafetyCertificateOutlined, ExperimentOutlined, AuditOutlined, ExclamationCircleOutlined, RocketOutlined } from '@ant-design/icons';
import { getComplianceDashboard } from "@/app/services/api/complianceAPI";

// ============================================================================
// DATA QUALITY & COMPLETENESS - Required parameters for each methodology
// ============================================================================
const REQUIRED_PARAMS: Record<string, { core: any[]; compliance: any[]; optional: any[] }> = {
  // ============================================================================
  // PURO GSC 2024 Methodology Parameters
  // Note: C_stored and CORCs are CALCULATED outputs, not stored measurements
  // ============================================================================
  puro: {
    core: [
      { name: 'C_injected', label: 'CO2 Injected', category: 'Core Measurement', unit: 'tCO2', aliases: ['c_injected', 'CO2_injected', 'co2_injected'] },
      { name: 'E_project', label: 'Total Project Emissions', category: 'LCA Emissions', unit: 'tCO2e', aliases: ['e_project', 'total_emissions', 'E_Project'] },
      { name: 'E_capture', label: 'Capture Emissions', category: 'LCA Emissions', unit: 'tCO2e', aliases: ['e_capture', 'E_Capture', 'capture_emissions'] },
      { name: 'E_transport', label: 'Transport Emissions', category: 'LCA Emissions', unit: 'tCO2e', aliases: ['e_transport', 'E_Transport', 'transport_emissions'] },
      { name: 'E_injection', label: 'Injection Emissions', category: 'LCA Emissions', unit: 'tCO2e', aliases: ['e_injection', 'E_Injection', 'injection_emissions'] },
      { name: 'm_fluid', label: 'Fluid Mass', category: 'Core Measurement', unit: 'kg', aliases: ['mass_fluid', 'fluid_mass', 'M_fluid'] },
    ],
    compliance: [
      { name: 'E_reversal', label: 'Reversal Events', category: 'Reversal Tracking', unit: 'tCO2e', aliases: ['e_reversal', 'E_Reversal', 'reversal_events'] },
      { name: 'E_ECO', label: 'Embodied Emissions', category: 'Leakage Assessment', unit: 'tCO2e/yr', aliases: ['e_eco', 'E_eco', 'embodied_emissions'] },
      { name: 'E_MA', label: 'Market Activity Leakage', category: 'Leakage Assessment', unit: 'tCO2e', aliases: ['e_ma', 'E_ma', 'market_leakage'] },
      { name: 'E_leakage', label: 'Total Leakage', category: 'Leakage Assessment', unit: 'tCO2e', aliases: ['e_leakage', 'E_Leakage', 'total_leakage'] },
      { name: 'storage_permit_number', label: 'Storage Permit', category: 'Regulatory', unit: 'text', aliases: ['permit_number', 'storage_permit'] },
      { name: 'storage_type', label: 'Storage Type', category: 'Regulatory', unit: 'categorical', aliases: ['StorageType'] },
      { name: 'overall_uncertainty', label: 'Overall Uncertainty', category: 'Quality Assurance', unit: '%', aliases: ['measurement_error', 'uncertainty'] },
    ],
    optional: [
      { name: 'F_eligible_source', label: 'Source Eligibility', category: 'Eligibility Factors', unit: 'fraction', aliases: ['f_eligible_source', 'eligible_source'] },
      { name: 'F_eligible_biomass', label: 'Biomass Eligibility', category: 'Eligibility Factors', unit: 'fraction', aliases: ['f_eligible_biomass', 'eligible_biomass'] },
      { name: 'rho_CO2', label: 'CO2 Density', category: 'Reference Data', unit: 'kg/m³', aliases: ['rho_co2', 'co2_density'] },
      { name: 'T_ref', label: 'Reference Temperature', category: 'Reference Data', unit: 'K', aliases: ['t_ref', 'ref_temp'] },
      { name: 'p_ref', label: 'Reference Pressure', category: 'Reference Data', unit: 'bar', aliases: ['P_ref', 'ref_pressure'] },
    ],
  },
  // ============================================================================
  // ISOMETRIC Methodology Parameters (In-Situ Mineralization)
  // ============================================================================
  isometric: {
    core: [
      // Primary names + aliases for case-insensitive matching
      // Note: net_co2_removal is CALCULATED (co2_removed - total_emissions), not stored
      { name: 'co2_removed', label: 'CO2 Removed/Captured', category: 'Core Measurement', unit: 'tCO2', aliases: ['CO2_captured', 'co2_captured', 'CO2e_Removal', 'C_injected'] },
      { name: 'co2_stored', label: 'CO2 Stored', category: 'Core Measurement', unit: 'tCO2', aliases: ['CO2_stored', 'mineralized_co2', 'CO2e_Stored', 'C_stored'] },
      { name: 'm_fluid', label: 'Fluid Mass', category: 'Core Measurement', unit: 'kg', aliases: ['mass_fluid', 'fluid_mass', 'M_fluid'] },
      { name: 'C_mean_inj', label: 'Mean CO2 Concentration', category: 'Core Measurement', unit: 'fraction', aliases: ['c_mean_inj', 'CO2_concentration', 'mean_concentration'] },
      { name: 'CO2e_Energy', label: 'Energy Emissions', category: 'LCA Emissions', unit: 'tCO2e', aliases: ['co2e_energy', 'E_capture', 'energy_emissions'] },
      { name: 'CO2e_Transportation', label: 'Transport Emissions', category: 'LCA Emissions', unit: 'tCO2e', aliases: ['co2e_transportation', 'E_transport', 'transport_emissions'] },
    ],
    compliance: [
      { name: 'CO2e_Embodied', label: 'Embodied Emissions', category: 'LCA Emissions', unit: 'tCO2e', aliases: ['co2e_embodied', 'E_ECO', 'embodied_emissions'] },
      { name: 'CO2e_Leakage', label: 'Leakage Emissions', category: 'Leakage Assessment', unit: 'tCO2e', aliases: ['co2e_leakage', 'E_leakage', 'E_reversal', 'leakage_emissions'] },
      { name: 'CO2e_Misc', label: 'Misc Emissions', category: 'Other Emissions', unit: 'tCO2e', aliases: ['co2e_misc', 'E_MA', 'misc_emissions'] },
      { name: 'storage_permit_number', label: 'Storage Permit', category: 'Regulatory', unit: 'text', aliases: ['permit_number', 'storage_permit'] },
      { name: 'storage_type', label: 'Storage Type', category: 'Regulatory', unit: 'categorical', aliases: ['StorageType'] },
      { name: 'measurement_error', label: 'Measurement Error', category: 'Quality Assurance', unit: '%', aliases: ['overall_uncertainty', 'uncertainty'] },
    ],
    optional: [
      { name: 'biogenic_fraction', label: 'Biogenic Fraction', category: 'Source Analysis', unit: 'fraction', aliases: ['F_eligible_source'] },
      { name: 'biomass_fraction', label: 'Biomass Fraction', category: 'Source Analysis', unit: 'fraction', aliases: ['F_eligible_biomass'] },
      { name: 'E_released', label: 'Released Emissions', category: 'Emissions', unit: 'tCO2e', aliases: ['e_released', 'released_emissions'] },
    ],
  }
};

const getIcon = (index: number) => {
  const configs = [
    { gradient: 'linear-gradient(135deg, #FFE7BA 0%, #FFC078 100%)', icon: Database, color: '#FF7A1A', shadow: 'rgba(255, 122, 26, 0.25)' },
    { gradient: 'linear-gradient(135deg, #BAE7FF 0%, #91D5FF 100%)', icon: AlertTriangle, color: '#1890FF', shadow: 'rgba(24, 144, 255, 0.25)' },
    { gradient: 'linear-gradient(135deg, #D9F7BE 0%, #B7EB8F 100%)', icon: CheckCircle, color: '#52C41A', shadow: 'rgba(82, 196, 26, 0.25)' },
    { gradient: 'linear-gradient(135deg, #FFE7BA 0%, #FFC078 100%)', icon: TrendingUp, color: '#FAAD14', shadow: 'rgba(255, 122, 26, 0.25)' }
  ];

  const config = configs[index] || configs[0];
  const IconComponent = config.icon;

  return (
    <div style={{
      width: '56px',
      height: '56px',
      borderRadius: '14px',
      background: config.gradient,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: '16px',
      boxShadow: `0 8px 16px ${config.shadow}`
    }}>
      <IconComponent size={28} color={config.color} strokeWidth={2} />
    </div>
  );
};

// // Usage:
// {reportdata.map((item, index) => (
//   <div key={index} style={{...}}>
//     {getIcon(index)}
//     {/* rest of your card content */}
//   </div>
// ))}


// ============================================================================
// COMPLIANCE CHECK DEFINITIONS - Puro GSC 2024 & Isometric Standards
// ============================================================================
interface ComplianceCheck {
  id: string;
  requirement: string;
  section: string;
  status: 'PASSED' | 'REQUIRES' | 'FAILED' | 'PENDING';
  details: string;
  lastVerified: string;
  methodology: 'puro' | 'isometric' | 'both';
  icon: 'lca' | 'reversal' | 'permit' | 'biomass' | 'radiocarbon' | 'uncertainty' | 'embodied' | 'data' | 'buffer';
}

// 🔥 UPDATED: Correct section references per official Puro GSC 2024 Edition v.2 methodology
const PURO_COMPLIANCE_CHECKS: Omit<ComplianceCheck, 'status' | 'details' | 'lastVerified'>[] = [
  // LCA Requirements - Section 5 & Rule 4.5
  { id: 'lca_complete', requirement: 'LCA Emissions Complete (E_project)', section: 'Rule 4.5.1, Section 5', methodology: 'puro', icon: 'lca' },
  { id: 'e_capture', requirement: 'Capture Emissions (E_capture)', section: 'Rule 4.5.1, Subrule 5.2.6(a)', methodology: 'puro', icon: 'lca' },
  { id: 'e_transport', requirement: 'Transport Emissions (E_transport)', section: 'Rule 4.5.1, Subrule 5.2.6(b)', methodology: 'puro', icon: 'lca' },
  { id: 'e_injection', requirement: 'Injection Emissions (E_injection)', section: 'Rule 4.5.1, Subrule 5.2.6(c)', methodology: 'puro', icon: 'lca' },
  
  // Reversal & Storage - Section 4.7 & 7
  { id: 'reversal_logged', requirement: 'Reversal Events Logged (E_reversal)', section: 'Rule 4.7.1-4.7.3, Section 7.6', methodology: 'puro', icon: 'reversal' },
  { id: 'storage_permit', requirement: 'Storage Permit & Monitoring', section: 'Section 7.5, Rule 3.2', methodology: 'puro', icon: 'permit' },
  
  // Source Eligibility - Rule 4.4.5
  { id: 'f_eligible_source', requirement: 'Source Eligibility (F_eligible)', section: 'Rule 4.4.5, ISO 13833/ASTM D6866', methodology: 'puro', icon: 'radiocarbon' },
  { id: 'f_eligible_biomass', requirement: 'Biomass Sustainability Verified', section: 'Rule 4.4.5(d), Section 3.7', methodology: 'puro', icon: 'biomass' },
  
  // Uncertainty & Data Quality - Rule 4.8
  { id: 'uncertainty', requirement: 'Uncertainty Assessment Complete', section: 'Rule 4.8.2, Rule 4.8.4', methodology: 'puro', icon: 'uncertainty' },
  { id: 'data_completeness', requirement: 'Data Completeness ≥95%', section: 'Rule 4.4.7(a), Section 7.3', methodology: 'puro', icon: 'data' },
  
  // Released & Embodied Emissions
  { id: 'e_released', requirement: 'Released Emissions (E_released)', section: 'Rule 4.4.4', methodology: 'puro', icon: 'lca' },
  { id: 'embodied_emissions', requirement: 'Embodied Emissions (E_ECO, E_MA)', section: 'Section 5, Rule 4.5', methodology: 'puro', icon: 'embodied' },
  
  // Buffer Pool - Puro Registry Requirements
  { id: 'buffer_pool', requirement: 'Buffer Pool (5%) Withheld', section: 'Puro Registry Rules', methodology: 'puro', icon: 'buffer' },
  
  // CO2 Measurement - Rule 4.4.2
  { id: 'co2_measurement', requirement: 'CO2 Stream Measurement (m_fluid, F_CO2)', section: 'Rule 4.4.2, Rule 4.4.7', methodology: 'puro', icon: 'data' },
];

const ISOMETRIC_COMPLIANCE_CHECKS: Omit<ComplianceCheck, 'status' | 'details' | 'lastVerified'>[] = [
  { id: 'lca_complete', requirement: 'Total Emissions Complete', section: 'ICR Protocol', methodology: 'isometric', icon: 'lca' },
  { id: 'co2e_energy', requirement: 'Energy Emissions (CO2e_Energy)', section: 'Section 4.1', methodology: 'isometric', icon: 'lca' },
  { id: 'co2e_transport', requirement: 'Transport Emissions (CO2e_Transportation)', section: 'Section 4.2', methodology: 'isometric', icon: 'lca' },
  { id: 'co2e_embodied', requirement: 'Embodied Emissions (CO2e_Embodied)', section: 'Section 4.3', methodology: 'isometric', icon: 'embodied' },
  { id: 'co2e_leakage', requirement: 'Leakage Assessment (CO2e_Leakage)', section: 'Section 5', methodology: 'isometric', icon: 'reversal' },
  { id: 'storage_permit', requirement: 'Storage Site Permit', section: 'Section 6', methodology: 'isometric', icon: 'permit' },
  { id: 'biogenic_fraction', requirement: 'Biogenic Fraction Verified', section: 'Section 3.2', methodology: 'isometric', icon: 'radiocarbon' },
  { id: 'measurement_error', requirement: 'Measurement Uncertainty', section: 'Section 7', methodology: 'isometric', icon: 'uncertainty' },
  { id: 'data_completeness', requirement: 'Data Completeness ≥95%', section: 'Section 8', methodology: 'isometric', icon: 'data' },
  { id: 'buffer_pool', requirement: 'Buffer Pool (5%) Applied', section: 'Section 9', methodology: 'isometric', icon: 'buffer' },
];

const ReportGeneration = () => {
  const { setCurrent } = useAppContext();
  const [reportdata, setreportdata] = useState<any[]>([]);
  const [messageApi, contextHolder] = message.useMessage();
  const [loading, setLoading] = useState(false);
  const [reportSource, setReportSource] = useState<'live' | 'backend'>('backend');
  const [reportSourceMeta, setReportSourceMeta] = useState<any>(null);
  const [qualityMetrics, setQualityMetrics] = useState<any>(null);
  const [qualityLoading, setQualityLoading] = useState(false);
  
  // 🎯 NEW: Dynamic Compliance Checklist State
  const [complianceChecklist, setComplianceChecklist] = useState<ComplianceCheck[]>([]);
  const [complianceLoading, setComplianceLoading] = useState(false);
  const [complianceScore, setComplianceScore] = useState(0);
  const [complianceIssues, setComplianceIssues] = useState<{type: 'error' | 'warning' | 'info', message: string, section: string}[]>([]);
  
  // (Isometric submission moved to Isometric Registry Hub tab)
  
  // 🎯 NEW: Get project data from localStorage
  const [projectInfo, setProjectInfo] = useState({
    name: '',
    startDate: '',
    endDate: '',
    currentDate: ''
  });

  const loadLiveIntelligentParams = (subprojectId: string | null) => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('liveIntelligentParams');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) return null;
      if (subprojectId && parsed.subprojectId && parsed.subprojectId !== subprojectId) {
        return null;
      }
      return parsed;
    } catch (error) {
      console.error('❌ Failed to load live intelligent parameters:', error);
      return null;
    }
  };

  const fetchGetreportdata = async () => {
    try {
      console.log("📊 Fetching LATEST measurements for report...");
      
      // 🔥 FIX: Check which data source to use (file upload or manual input)
      const subprojectId = localStorage.getItem("selectedSubprojectId") || 
                          localStorage.getItem("subProjectId") || 
                          localStorage.getItem("subprojectId");
      
      if (!subprojectId) {
        messageApi.error("No subproject selected");
        return;
      }
      
      let measurements: any[] = [];
      let dataSource = "unknown";
      let usedLiveCache = false;
      
      const liveCache = loadLiveIntelligentParams(subprojectId);
      if (liveCache) {
        measurements = liveCache.rows;
        dataSource = "live_cache";
        usedLiveCache = true;
        setReportSource('live');
        setReportSourceMeta(liveCache);
        console.log(`✅ Using LIVE CACHE data: ${measurements.length} measurements (updated ${liveCache.updatedAt})`);
      } else {
        // 🔥 CRITICAL FIX: Fetch from manual_input (intelligent parameters) NOT raw CSV
        console.log("🔍 Fetching intelligent parameters from manual input (backend)...");
        measurements = await getManualInput();
        dataSource = "manual_input";
        usedLiveCache = false;
        setReportSource('backend');
        setReportSourceMeta(null);
        console.log(`✅ Using MANUAL INPUT data: ${measurements.length} measurements`);
      }
      
      if (!measurements || measurements.length === 0) {
        console.warn("⚠️ No measurements found in either source");
        messageApi.warning({
          content: "No measurement data found. Please complete Data Validation first.",
          duration: 5
        });
        setreportdata([]);
        return;
      }
      
      console.log(`✅ Loaded ${measurements.length} measurements from ${dataSource}`);
      
      // ✅ Calculate report data dynamically from measurements
      const calculatedData = calculateReportData(measurements, usedLiveCache);
      
      setreportdata(calculatedData);
      console.log("✅ Report data calculated:", calculatedData);

      // Persist for Data Flow visualization
      try { localStorage.setItem('dataflow_reportdata', JSON.stringify(calculatedData)); } catch { /* ignore */ }
    } catch (error: any) {
      console.error("❌ Error fetching report data:", error);
      messageApi.error({
        content: `Failed to load measurements: ${error?.message || 'Unknown error'}`,
        duration: 5
      });
      setreportdata([]);
    }
  };

  // ✅ NEW: Calculate report data from measurements (same logic as CalculationDiagnostics)
  const calculateReportData = (measurements: any[], usedLiveCache: boolean) => {
    try {
      console.log("🧮 Calculating report data from measurements...");
      console.log(`   Data source: ${usedLiveCache ? 'LIVE CACHE (includes manual edits)' : 'BACKEND SNAPSHOT (last saved)'}`);
      
      // 🔥 FAST FIX: Check if this is ISO methodology
      const selectedRegistry = localStorage.getItem('selectedRegistry');
      const selectedMethodology = localStorage.getItem('selectedMethodology');
      
      if (selectedRegistry === 'Isometric' || selectedRegistry === 'ISO') {
        console.log('🎯 ISO methodology detected - using ISO calculation');
        
        // Case-insensitive parameter finder with alias support
        const findValue = (paramName: string, ...aliases: string[]): number => {
          const allNames = [paramName, ...aliases];
          for (const name of allNames) {
            const row = measurements.find(m => {
              const p = m.PARAMETER || m.parameter || '';
              return p.toLowerCase() === name.toLowerCase();
            });
            if (row) {
              const rawVal = row?.VALUE ?? row?.value ?? 0;
              const val = parseFloat(rawVal);
              if (Number.isNaN(val)) return 0;
              if (val !== 0 || name === paramName) return val;
            }
          }
          return 0;
        };
        
        // --- Step 1: Get m_fluid (CO2-containing fluid mass in tonnes) ---
        const m_fluid = findValue('m_fluid');
        
        // --- Step 2: Get C_mean_inj (CO2 concentration fraction) ---
        let C_mean_inj = findValue('C_mean_inj', 'c_mean_inj', 'F_CO2', 'co2_concentration');
        // co2_purity is 0-100%, convert to fraction
        if (C_mean_inj === 0) {
          const purity = findValue('co2_purity');
          if (purity > 0) C_mean_inj = purity > 1 ? purity / 100 : purity;
        }
        // For DAC/mineralization: pure CO2 stream if we have m_fluid but no concentration
        if (C_mean_inj === 0 && m_fluid > 0) {
          C_mean_inj = 1.0;
          console.log('ℹ️ C_mean_inj defaulted to 1.0 (pure CO2 stream for DAC)');
        }
        
        // --- Step 3: Calculate co2_removed ---
        let co2_removed = findValue('co2_removed', 'CO2_captured', 'co2_captured', 'CO2e_Removal', 'C_injected');
        // If not directly available, derive from m_fluid * C_mean_inj
        if (co2_removed === 0 && m_fluid > 0) {
          co2_removed = m_fluid * C_mean_inj;
          console.log(`📊 Calculated co2_removed = m_fluid(${m_fluid}) × C_mean_inj(${C_mean_inj}) = ${co2_removed.toFixed(4)}`);
        }
        
        // --- Step 4: Get emissions ---
        const co2e_energy = findValue('CO2e_Energy', 'co2e_energy', 'E_capture');
        const co2e_transport = findValue('CO2e_Transportation', 'co2e_transportation', 'E_transport');
        const co2e_embodied = findValue('CO2e_Embodied', 'co2e_embodied', 'E_ECO');
        const co2e_leakage = findValue('CO2e_Leakage', 'co2e_leakage', 'E_leakage', 'E_reversal');
        const co2e_misc = findValue('CO2e_Misc', 'co2e_misc', 'E_MA');
        const e_released = findValue('E_released', 'e_released');
        
        // Sum LCA emissions from LCA_CALCULATION source
        const lcaRows = measurements.filter(m => {
          const src = (m.SOURCE || m.source || '').toUpperCase();
          return src === 'LCA_CALCULATION';
        });
        const lcaTotal = lcaRows.reduce((sum, m) => { const v = parseFloat(m.VALUE ?? m.value ?? 0); return sum + (Number.isNaN(v) ? 0 : v); }, 0);
        
        // Try to find pre-calculated total, otherwise sum components or use LCA
        let total_emissions = findValue('total_emissions', 'E_project');
        
        if (total_emissions === 0 && lcaTotal > 0) {
          total_emissions = lcaTotal;
          console.log('📊 total_emissions from LCA rows:', lcaTotal);
        }
        if (total_emissions === 0) {
          total_emissions = co2e_energy + co2e_transport + co2e_embodied + co2e_leakage + co2e_misc;
          console.log('📊 total_emissions from components:', total_emissions);
        }
        if (total_emissions === 0 && e_released > 0) {
          total_emissions = e_released;
        }
        
        // --- Step 5: Net removal ---
        // Use Isometric authoritative value when available (even if negative — consistent with DQR)
        const isoNetTonnes = findValue('isometric_net_removal_tonnes');
        let net_co2_removal = findValue('net_co2_removal', 'NCR');
        let netSource = 'local';
        if (isoNetTonnes !== 0) {
          net_co2_removal = isoNetTonnes;
          netSource = isoNetTonnes > 0 ? 'isometric' : 'isometric_negative';
        } else if (net_co2_removal === 0 && co2_removed > 0) {
          net_co2_removal = co2_removed - (e_released + total_emissions);
        }

        // Gross capture: net + total emissions (for consistency with DQR)
        const gross_capture = net_co2_removal > 0 ? net_co2_removal + total_emissions : co2_removed;
        
        // --- Step 6: Efficiency ---
        let net_removal_efficiency = findValue('net_removal_efficiency');
        if (net_removal_efficiency === 0 && gross_capture > 0) {
          net_removal_efficiency = (net_co2_removal / gross_capture) * 100;
        }

        // --- Step 7: Credits issuable ---
        const credits_issuable = Math.max(net_co2_removal, 0);
        
        console.log('✅ ISO Report values:', { 
          m_fluid, C_mean_inj, co2_removed, gross_capture,
          total_emissions, e_released,
          net_co2_removal, net_removal_efficiency, netSource,
          lcaTotal, credits_issuable,
          components: { co2e_energy, co2e_transport, co2e_embodied, co2e_leakage, co2e_misc }
        });
        
        return [
          {
            calculation_step: "GROSS CO2 CAPTURE",
            calculated_value: gross_capture.toFixed(4),
            unit: "tCO2",
            formula_used: netSource === 'isometric'
              ? `Net Removal (${net_co2_removal.toFixed(2)}) + Total Emissions (${total_emissions.toFixed(2)}) = ${gross_capture.toFixed(4)}`
              : C_mean_inj >= 1.0
                ? `m_fluid (pure CO2) = ${m_fluid.toFixed(4)} tCO2`
                : `m_fluid(${m_fluid.toFixed(4)}) × C_mean_inj(${C_mean_inj.toFixed(4)}) = ${co2_removed.toFixed(4)}`
          },
          {
            calculation_step: "TOTAL LIFECYCLE EMISSIONS",
            calculated_value: total_emissions.toFixed(4),
            unit: "tCO2e",
            formula_used: lcaTotal > 0
              ? `LCA entries total: ${lcaTotal.toFixed(4)} tCO2e`
              : `CO2e_Energy(${co2e_energy.toFixed(2)}) + Transport(${co2e_transport.toFixed(2)}) + Embodied(${co2e_embodied.toFixed(2)}) + Leakage(${co2e_leakage.toFixed(2)}) + Misc(${co2e_misc.toFixed(2)})`
          },
          {
            calculation_step: "NET CO2 REMOVAL",
            calculated_value: net_co2_removal.toFixed(4),
            unit: "tCO2",
            formula_used: netSource === 'isometric'
              ? `Isometric authoritative: ${net_co2_removal.toFixed(4)} tCO2`
              : `co2_removed(${co2_removed.toFixed(2)}) − total_emissions(${total_emissions.toFixed(2)}) = ${net_co2_removal.toFixed(4)}`
          },
          {
            calculation_step: "NET REMOVAL EFFICIENCY",
            calculated_value: net_removal_efficiency.toFixed(2),
            unit: "percent",
            formula_used: `(${net_co2_removal.toFixed(2)} / ${gross_capture.toFixed(2)}) × 100 = ${net_removal_efficiency.toFixed(2)}%`
          },
          {
            calculation_step: "CREDITS ISSUABLE",
            calculated_value: credits_issuable.toFixed(4),
            unit: "tCO2",
            formula_used: `1 credit = 1 tCO2 net removed → ${credits_issuable.toFixed(4)} credits`
          }
        ];
      }
      
      // 🔥 VERRA VCS LOGIC
      if (selectedRegistry === 'Verra' || selectedRegistry === 'VERRA') {
        console.log('🎯 Verra VCS methodology detected - using Verra calculation');
        
        const findValue = (paramName: string): number => {
          const row = measurements.find(m => 
            (m.PARAMETER === paramName || m.parameter === paramName)
          );
          const v = parseFloat(row?.VALUE ?? row?.value ?? 0);
          return Number.isNaN(v) ? 0 : v;
        };
        
        const co2_captured_mass = findValue('co2_captured_mass');
        const net_co2_stored = findValue('net_co2_stored');
        const project_emissions = findValue('project_emissions');
        const emission_reductions = findValue('emission_reductions');
        const net_vcus = findValue('net_vcus');
        const storage_efficiency = findValue('storage_efficiency') || (co2_captured_mass > 0 ? ((net_co2_stored / co2_captured_mass) * 100) : 0);
        const net_climate_benefit = findValue('net_climate_benefit') || (net_co2_stored - project_emissions);
        
        console.log('✅ Verra VCS values:', { 
          co2_captured_mass, 
          net_co2_stored, 
          project_emissions, 
          net_vcus, 
          storage_efficiency,
          net_climate_benefit 
        });
        
        return [
          {
            calculation_step: "TOTAL CO2 CAPTURED",
            calculated_value: co2_captured_mass.toFixed(4),
            unit: "tonnes",
            formula_used: "Sum of all CO2 captured"
          },
          {
            calculation_step: "NET CO2 STORED",
            calculated_value: net_co2_stored.toFixed(4),
            unit: "tonnes",
            formula_used: "co2_injected - surface_leakage - subsurface_leakage - pipeline_losses"
          },
          {
            calculation_step: "STORAGE EFFICIENCY",
            calculated_value: storage_efficiency.toFixed(2),
            unit: "percent",
            formula_used: "(net_co2_stored / co2_captured) × 100"
          },
          {
            calculation_step: "PROJECT EMISSIONS",
            calculated_value: project_emissions.toFixed(4),
            unit: "tCO2e",
            formula_used: "electricity × grid_factor × (1 - renewable_fraction)"
          },
          {
            calculation_step: "EMISSION REDUCTIONS",
            calculated_value: emission_reductions.toFixed(4),
            unit: "tCO2e",
            formula_used: "baseline_emissions - project_emissions"
          },
          {
            calculation_step: "NET CLIMATE BENEFIT",
            calculated_value: net_climate_benefit.toFixed(4),
            unit: "tCO2e",
            formula_used: "net_co2_stored - project_emissions"
          },
          {
            calculation_step: "NET VCUs ISSUED",
            calculated_value: net_vcus.toFixed(4),
            unit: "VCUs",
            formula_used: "total_credits - buffer_deduction"
          }
        ];
      }
      
      // 🔥 PURO LOGIC (existing code continues below)
      
      // Helper to parse metadata
      const parseMetadata = (meta: any) => {
        if (!meta) return {};
        if (typeof meta === 'string') {
          try {
            return JSON.parse(meta);
          } catch (e) {
            return {};
          }
        }
        return meta;
      };

      // Helper to find parameter
      const findParam = (paramName: string) => {
        return measurements.find(row => 
          row.PARAMETER === paramName || row.parameter === paramName
        );
      };
      
      // 🔥 CRITICAL: Helper function to get parameter value (considering manual overrides)
      const getParameterValue = (paramName: string): number => {
        const param = findParam(paramName);
        if (!param) return 0;

        // 🔥 Check for manual override first
        const metadata = parseMetadata(param.METADATA || param.metadata);
        const hasManualOverride = Boolean(
          param._isEdited ||
          param.source === 'manual' ||
          param._source === 'manual' ||
          metadata?.manual_override ||
          metadata?.source === 'manual'
        );

        if (hasManualOverride) {
          console.log(`🔧 Using MANUAL OVERRIDE for ${paramName}`);
        }

        const rawValue = param.VALUE ?? param.value;
        if (rawValue === null || rawValue === undefined || rawValue === '') return 0;
        const numericValue = Number(rawValue);
        return Number.isNaN(numericValue) ? 0 : numericValue;
      };
      
      // Helper to get manual override value if it exists
      const getManualOverrideValue = (paramName: string): number | undefined => {
        const param = findParam(paramName);
        if (!param) return undefined;

        const metadata = parseMetadata(param.METADATA || param.metadata);
        const hasManualOverride = Boolean(
          param._isEdited ||
          param.source === 'manual' ||
          param._source === 'manual' ||
          metadata?.manual_override ||
          metadata?.source === 'manual'
        );

        if (!hasManualOverride) return undefined;

        const rawValue = param.VALUE ?? param.value;
        if (rawValue === null || rawValue === undefined || rawValue === '') return undefined;
        const numericValue = Number(rawValue);
        return Number.isNaN(numericValue) ? undefined : numericValue;
      };
      
      // Get all parameters (with manual override support)
      const m_fluid = getParameterValue('m_fluid'); // Already in tonnes from backend
      const F_CO2_mass_frac = getParameterValue('F_CO2_mass_frac') || getParameterValue('F_CO2');
      const E_released = getParameterValue('E_released');
      const E_capture = getParameterValue('E_capture');
      const E_transport = getParameterValue('E_transport');
      const E_injection = getParameterValue('E_injection');
      const E_ECO = getParameterValue('E_ECO');
      const E_MA = getParameterValue('E_MA');
      const E_reversal = getParameterValue('E_reversal');
      
      // 🔥 Get eligibility and supplier fractions
      const F_eligible_daccs = getParameterValue('F_eligible_daccs');
      const F_eligible_source = getParameterValue('F_eligible_source');
      const F_supplier_raw = getParameterValue('F_supplier');
      
      // Get monitoring hours from metadata
      let monitoringHours = 1;
      const mFluidRow = findParam('m_fluid');
      
      if (mFluidRow && mFluidRow.METADATA) {
        try {
          const metadata = parseMetadata(mFluidRow.METADATA);
          
          if (metadata.timeSpanHours && metadata.timeSpanHours > 0) {
            monitoringHours = parseFloat(metadata.timeSpanHours);
          }
        } catch (e) {
          console.warn('⚠️ Failed to parse m_fluid metadata');
        }
      }
      
      console.log("📊 Report Input values:");
      console.log("   m_fluid:", m_fluid, "tonnes");
      console.log("   monitoringHours:", monitoringHours, "hours");
      console.log("   F_CO2_mass_frac:", F_CO2_mass_frac);
      console.log("   E_capture:", E_capture, "tCO2e");
      console.log("   E_injection:", E_injection, "tCO2e");
      console.log("   F_supplier_raw:", F_supplier_raw);
      
      // 🔥 CRITICAL: Use same calculation logic as PuroGSC2024Diagnostics
      
      // Equation 3: C_injected = m_fluid × F_CO2
      const computedC_injected = m_fluid * F_CO2_mass_frac;
      const C_injected_override = getManualOverrideValue('C_injected');
      const C_injected = C_injected_override !== undefined ? C_injected_override : computedC_injected;
      
      // Equation 2: C_stored = (C_injected - E_released) × F_eligible × F_supplier
      const F_eligible = F_eligible_daccs || F_eligible_source || 1.0;
      const F_supplier = F_supplier_raw || 1.0;
      const computedC_stored = (C_injected - E_released) * F_eligible * F_supplier;
      const C_stored_override = getManualOverrideValue('C_stored');
      const C_stored = C_stored_override !== undefined ? C_stored_override : computedC_stored;
      
      // Equation 10: E_project = E_capture + E_transport + E_injection
      const computedE_project = E_capture + E_transport + E_injection;
      const E_project_override = getManualOverrideValue('E_project');
      const E_project = E_project_override !== undefined ? E_project_override : computedE_project;
      
      // E_leakage = E_ECO + E_MA (Equation 11)
      const computedE_leakage = E_ECO + E_MA;
      const E_leakage_override = getManualOverrideValue('E_leakage');
      const E_leakage = E_leakage_override !== undefined ? E_leakage_override : computedE_leakage;
      
      // Equation 1: Net Removal = C_stored - E_project - E_leakage - E_reversal
      const computedCORCs_net_removal = C_stored - E_project - E_leakage - E_reversal;
      const CORCs_override = getManualOverrideValue('CORCs_net_removal') || getManualOverrideValue('net_co2_removal');
      const net_co2_removal = CORCs_override !== undefined ? CORCs_override : computedCORCs_net_removal;
      
      // Net Removal Efficiency = (Net Removal / C_stored) × 100
      const computedNetRemovalEfficiency = (C_stored !== 0 && net_co2_removal != null) ? (net_co2_removal / C_stored) * 100 : 0;
      const netRemovalEfficiency_override = getManualOverrideValue('net_removal_efficiency');
      const net_removal_efficiency = netRemovalEfficiency_override !== undefined ? netRemovalEfficiency_override : computedNetRemovalEfficiency;
      
      // ✅ NEW: Buffer Pool Calculations (5% Puro Standard)
      const buffer_percentage = 5; // Per Puro Earth registry requirements
      const buffer_withholding = net_co2_removal * (buffer_percentage / 100);
      const CORCs_issuable = net_co2_removal - buffer_withholding;
      
      console.log("✅ REPORT GENERATION - Calculated values (using YAML formulas + manual overrides):");
      console.log(`   m_fluid: ${m_fluid.toFixed(4)} tonnes`);
      console.log(`   F_CO2: ${F_CO2_mass_frac.toFixed(4)}`);
      console.log(`   C_injected: ${C_injected.toFixed(4)} tCO2 ${C_injected_override !== undefined ? '🔧 (MANUAL OVERRIDE)' : `(= ${m_fluid.toFixed(4)} × ${F_CO2_mass_frac.toFixed(4)})`}`);
      console.log(`   F_eligible: ${F_eligible.toFixed(4)}`);
      console.log(`   F_supplier: ${F_supplier.toFixed(4)}`);
      console.log(`   C_stored: ${C_stored.toFixed(4)} tCO2 ${C_stored_override !== undefined ? '🔧 (MANUAL OVERRIDE)' : `(= (${C_injected.toFixed(4)} - ${E_released.toFixed(4)}) × ${F_eligible.toFixed(4)} × ${F_supplier.toFixed(4)})`}`);
      console.log(`   E_project: ${E_project.toFixed(4)} tCO2e ${E_project_override !== undefined ? '🔧 (MANUAL OVERRIDE)' : `(= ${E_capture.toFixed(4)} + ${E_transport.toFixed(4)} + ${E_injection.toFixed(4)})`}`);
      console.log(`   E_leakage: ${E_leakage.toFixed(4)} tCO2e ${E_leakage_override !== undefined ? '🔧 (MANUAL OVERRIDE)' : ''}`);
      console.log(`   E_reversal: ${E_reversal.toFixed(4)} tCO2e`);
      console.log(`   net_co2_removal: ${net_co2_removal.toFixed(4)} tCO2 ${CORCs_override !== undefined ? '🔧 (MANUAL OVERRIDE)' : ''}`);
      console.log(`   net_removal_efficiency: ${net_removal_efficiency.toFixed(2)}% ${netRemovalEfficiency_override !== undefined ? '🔧 (MANUAL OVERRIDE)' : ''}`);
      console.log(`   🎯 buffer_withholding: ${buffer_withholding.toFixed(4)} CORCs (${buffer_percentage}% of net removal)`);
      console.log(`   🎯 CORCs_issuable: ${CORCs_issuable.toFixed(4)} CORCs (after buffer deduction)`);
      
      // Return report data in expected format (using correct YAML naming)
      return [
        {
          calculation_step: "GROSS CO2 CAPTURE",
          calculated_value: C_stored.toFixed(2),
          unit: "tCO2",
          formula_used: "(C_injected - E_released) × F_eligible × F_supplier"
        },
        {
          calculation_step: "TOTAL LIFECYCLE EMISSIONS",
          calculated_value: E_project.toFixed(2),
          unit: "tCO2e",
          formula_used: "E_capture + E_transport + E_injection"
        },
        {
          calculation_step: "NET CO2 REMOVAL",
          calculated_value: net_co2_removal.toFixed(2),
          unit: "tCO2",
          formula_used: "C_stored - E_project - E_leakage - E_reversal"
        },
        {
          calculation_step: "BUFFER POOL WITHHOLDING",
          calculated_value: buffer_withholding.toFixed(2),
          unit: "CORCs",
          formula_used: `CORCs_net_removal × (${buffer_percentage}% / 100)`
        },
        {
          calculation_step: "CORCs ISSUABLE",
          calculated_value: CORCs_issuable.toFixed(2),
          unit: "CORCs",
          formula_used: "CORCs_net_removal - buffer_withholding"
        },
        {
          calculation_step: "NET REMOVAL EFFICIENCY",
          calculated_value: net_removal_efficiency.toFixed(2),
          unit: "percent",
          formula_used: "(Net Removal / C_stored) × 100"
        }
      ];
    } catch (error) {
      console.error("❌ Error calculating report data:", error);
      return [];
    }
  };

  // 🎯 NEW: Fetch project info from localStorage
  const fetchProjectInfo = () => {
    const projectName = localStorage.getItem("projectname") || "N/A";
    const startDate = localStorage.getItem("projectStartDate") || "";
    const endDate = localStorage.getItem("projectEndDate") || "";
    const currentDate = new Date().toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric' 
    });

    setProjectInfo({
      name: projectName,
      startDate: startDate,
      endDate: endDate,
      currentDate: currentDate
    });

    console.log("📊 Project Info:", {
      name: projectName,
      startDate: startDate,
      endDate: endDate,
      currentDate: currentDate
    });
  };

  // ============================================================================
  // DATA QUALITY & COMPLETENESS - Load and calculate quality metrics
  // ============================================================================
  const loadDataQuality = async () => {
    setQualityLoading(true);
    try {
      const subprojectId = localStorage.getItem("selectedSubprojectId") || 
                          localStorage.getItem("subProjectId") || 
                          localStorage.getItem("subprojectId");
      const tenantId = localStorage.getItem("tenantId") || localStorage.getItem("selectedTenantId");
      const methodologyCode = localStorage.getItem("selectedMethodology") || localStorage.getItem("methodology") || 'GSC2024';
      
      if (!subprojectId) {
        console.error('No subprojectId found');
        setQualityLoading(false);
        return;
      }
      
      // Determine methodology
      const methodology = localStorage.getItem('selectedMethodology') || localStorage.getItem('methodology') || '';
      const registry = localStorage.getItem('selectedRegistry') || localStorage.getItem('registry') || '';
      const isIsometric = methodology?.toLowerCase().includes('iso') || registry?.toLowerCase().includes('isometric');
      const methodologyKey = isIsometric ? 'isometric' : 'puro';
      const requiredParams = REQUIRED_PARAMS[methodologyKey];
      
      // Try multiple sources for measurements
      let measurements: any[] = [];
      
      // 1. Try database first via getManualInput
      try {
        const dbData = await getManualInput();
        if (dbData && Array.isArray(dbData) && dbData.length > 0) {
          measurements = dbData;
          console.log('📊 Loaded measurements from database:', measurements.length);
        }
      } catch (apiError) {
        console.warn('⚠️ Database fetch failed:', apiError);
      }
      
      // 2. Fallback to localStorage if database is empty
      if (measurements.length === 0) {
        try {
          const liveParams = localStorage.getItem('liveIntelligentParams');
          if (liveParams) {
            const parsed = JSON.parse(liveParams);
            if (parsed.rows && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
              measurements = parsed.rows;
              console.log('📊 Loaded measurements from localStorage (liveIntelligentParams):', measurements.length);
            }
          }
        } catch (err) {
          console.warn('⚠️ localStorage parse error:', err);
        }
      }
      
      // 3. Use reportdata if available (normalize to measurement-like format)
      if (measurements.length === 0 && reportdata && Array.isArray(reportdata) && reportdata.length > 0) {
        measurements = reportdata.map((r: any) => ({ ...r, value: r.value ?? r.VALUE ?? 0 }));
      }
      
      // 4. Try alternate API endpoint as last resort
      if (measurements.length === 0) {
        try {
          const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'}/api/manual-input/${tenantId}/${methodologyCode}/${subprojectId}`);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const data = await response.json();
          if (data.success && (data.measurements || data.data)) {
            measurements = data.measurements || data.data || [];
            console.log('📊 Loaded from alternate API:', measurements.length);
          }
        } catch (err) {
          console.warn('⚠️ Alternate API failed:', err);
        }
      }
      
      console.log('📊 Total measurements for quality metrics:', measurements.length);
      
      const data = { success: measurements.length > 0, measurements };
      
      if (data.success && data.measurements) {
        const measurements = data.measurements;
        
        // Create map supporting both UPPERCASE and lowercase parameter keys
        const paramMap = new Map();
        measurements.forEach((m: any) => {
          const paramName = m.PARAMETER || m.parameter;
          if (paramName) {
            // Store with original name AND lowercase version for case-insensitive matching
            paramMap.set(paramName, m);
            paramMap.set(paramName.toLowerCase(), m);
          }
        });
        
        console.log('📊 Parameter map keys:', Array.from(paramMap.keys()));
        
        // Helper to get value from measurement (supports both VALUE and value keys)
        const getValue = (m: any) => m?.VALUE ?? m?.value;
        const getSource = (m: any) => {
          if (!m) return 'Unknown';
          // Try different source locations
          return m.SOURCE || m.source || 
                 (typeof m.METADATA === 'object' ? m.METADATA?.source : null) ||
                 (typeof m.metadata === 'object' ? m.metadata?.source : null) ||
                 'Manual';
        };
        
        // Helper to find parameter with alias support
        const findParam = (param: any) => {
          // Try primary name (exact match)
          if (paramMap.has(param.name)) return paramMap.get(param.name);
          // Try lowercase primary name
          if (paramMap.has(param.name.toLowerCase())) return paramMap.get(param.name.toLowerCase());
          // Try aliases if defined
          if (param.aliases && Array.isArray(param.aliases)) {
            for (const alias of param.aliases) {
              if (paramMap.has(alias)) return paramMap.get(alias);
              if (paramMap.has(alias.toLowerCase())) return paramMap.get(alias.toLowerCase());
            }
          }
          return null;
        };
        
        // Core parameters check
        const coreResults = requiredParams.core.map((param: any) => {
          const measurement = findParam(param);
          return {
            ...param,
            present: measurement !== null,
            value: getValue(measurement),
            source: getSource(measurement),
          };
        });
        
        // Compliance parameters check
        const complianceResults = requiredParams.compliance.map((param: any) => {
          const measurement = findParam(param);
          return {
            ...param,
            present: measurement !== null,
            value: getValue(measurement),
            source: getSource(measurement),
          };
        });
        
        // Optional parameters check
        const optionalResults = requiredParams.optional.map((param: any) => {
          const measurement = findParam(param);
          return {
            ...param,
            present: measurement !== null,
            value: getValue(measurement),
            source: getSource(measurement),
          };
        });
        
        // Calculate completeness scores
        const coreComplete = coreResults.filter(r => r.present).length;
        const complianceComplete = complianceResults.filter(r => r.present).length;
        const optionalComplete = optionalResults.filter(r => r.present).length;
        
        const corePercentage = requiredParams.core.length > 0 ? Math.round((coreComplete / requiredParams.core.length) * 100) : 0;
        const compliancePercentage = requiredParams.compliance.length > 0 ? Math.round((complianceComplete / requiredParams.compliance.length) * 100) : 0;
        const optionalPercentage = requiredParams.optional.length > 0 ? Math.round((optionalComplete / requiredParams.optional.length) * 100) : 0;
        const totalRequired = requiredParams.core.length + requiredParams.compliance.length;
        const overallPercentage = totalRequired > 0 ? Math.round(
          ((coreComplete + complianceComplete) / totalRequired) * 100
        ) : 0;
        
        // Data source distribution
        const sourceDistribution: Record<string, number> = {};
        measurements.forEach((m: any) => {
          const source = getSource(m);
          sourceDistribution[source] = (sourceDistribution[source] || 0) + 1;
        });
        
        setQualityMetrics({
          isIsometric,
          methodologyName: isIsometric ? 'Isometric' : 'Puro GSC2024',
          core: { results: coreResults, complete: coreComplete, total: requiredParams.core.length, percentage: corePercentage },
          compliance: { results: complianceResults, complete: complianceComplete, total: requiredParams.compliance.length, percentage: compliancePercentage },
          optional: { results: optionalResults, complete: optionalComplete, total: requiredParams.optional.length, percentage: optionalPercentage },
          overall: overallPercentage,
          totalParameters: measurements.length,
          sourceDistribution,
        });
        
        console.log('✅ Quality metrics calculated:', {
          overall: overallPercentage,
          core: corePercentage,
          compliance: compliancePercentage,
          totalParams: measurements.length
        });
      } else {
        // No data found - set empty metrics
        console.warn('⚠️ No measurements found for quality metrics');
        setQualityMetrics({
          isIsometric,
          methodologyName: isIsometric ? 'Isometric' : 'Puro GSC2024',
          core: { results: requiredParams.core.map((p: any) => ({ ...p, present: false, value: null, source: 'N/A' })), complete: 0, total: requiredParams.core.length, percentage: 0 },
          compliance: { results: requiredParams.compliance.map((p: any) => ({ ...p, present: false, value: null, source: 'N/A' })), complete: 0, total: requiredParams.compliance.length, percentage: 0 },
          optional: { results: requiredParams.optional.map((p: any) => ({ ...p, present: false, value: null, source: 'N/A' })), complete: 0, total: requiredParams.optional.length, percentage: 0 },
          overall: 0,
          totalParameters: 0,
          sourceDistribution: {},
        });
      }
    } catch (error) {
      console.error('Error loading data quality:', error);
    } finally {
      setQualityLoading(false);
    }
  };

  // ============================================================================
  // DYNAMIC COMPLIANCE CHECKLIST - Fetches real data from compliance module
  // ============================================================================
  const loadComplianceChecklist = useCallback(async () => {
    setComplianceLoading(true);
    try {
      const subprojectId = localStorage.getItem("selectedSubprojectId") || 
                          localStorage.getItem("subProjectId") || 
                          localStorage.getItem("subprojectId");
      
      if (!subprojectId) {
        console.warn('⚠️ No subproject ID for compliance check');
        return;
      }
      
      // Determine methodology
      const selectedRegistry = localStorage.getItem('selectedRegistry') || '';
      const isIsometric = selectedRegistry === 'Isometric' || selectedRegistry === 'ISO';
      const checksToUse = isIsometric ? ISOMETRIC_COMPLIANCE_CHECKS : PURO_COMPLIANCE_CHECKS;
      
      // Fetch compliance dashboard data
      let complianceDashboard: any = null;
      try {
        complianceDashboard = await getComplianceDashboard(subprojectId);
        console.log('✅ Compliance dashboard loaded:', complianceDashboard);
      } catch (err) {
        console.warn('⚠️ Could not fetch compliance dashboard:', err);
      }
      
      // Fetch measurements for parameter checks - Try multiple sources
      let measurements: any[] = [];
      
      // 1. Try database first
      try {
        const dbData = await getManualInput();
        if (dbData && Array.isArray(dbData) && dbData.length > 0) {
          measurements = dbData;
          console.log('✅ Measurements loaded from database:', measurements.length);
        }
      } catch (err) {
        console.warn('⚠️ Could not fetch measurements from database:', err);
      }
      
      // 2. Fallback to localStorage if database is empty
      if (measurements.length === 0) {
        try {
          const liveParams = localStorage.getItem('liveIntelligentParams');
          if (liveParams) {
            const parsed = JSON.parse(liveParams);
            if (parsed.rows && Array.isArray(parsed.rows)) {
              measurements = parsed.rows;
              console.log('✅ Measurements loaded from localStorage:', measurements.length);
            }
          }
        } catch (err) {
          console.warn('⚠️ Could not parse localStorage data:', err);
        }
      }
      
      // 3. Also try to get report data if available
      if (measurements.length === 0 && reportdata && reportdata.length > 0) {
        measurements = reportdata;
        console.log('✅ Using reportdata for compliance check:', measurements.length);
      }
      
      console.log('📊 Total measurements for compliance check:', measurements.length);
      
      // Build parameter map for quick lookup (case-insensitive)
      const paramMap = new Map<string, any>();
      measurements.forEach((m: any) => {
        const paramName = m.PARAMETER || m.parameter;
        if (paramName) {
          paramMap.set(paramName.toLowerCase(), m);
          // Also add with original case
          paramMap.set(paramName, m);
        }
      });
      
      console.log('📊 Parameters in map:', Array.from(paramMap.keys()).slice(0, 20));
      
      const getValue = (m: any) => {
        if (!m) return null;
        const val = m.VALUE ?? m.value;
        if (val === null || val === undefined || val === '' || val === 'null' || val === 'undefined') {
          return null;
        }
        return val;
      };
      
      const issues: {type: 'error' | 'warning' | 'info', message: string, section: string}[] = [];
      const now = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      
      // Generate dynamic checklist
      const dynamicChecklist: ComplianceCheck[] = checksToUse.map(check => {
        let status: 'PASSED' | 'REQUIRES' | 'FAILED' | 'PENDING' = 'PENDING';
        let details = 'Not evaluated';
        let lastVerified = '';
        
        // Check specific requirements based on ID
        switch (check.id) {
          case 'lca_complete': {
            const eProject = paramMap.get('e_project') || paramMap.get('total_emissions');
            const val = getValue(eProject);
            if (val !== null && Number(val) > 0) {
              status = 'PASSED';
              details = `E_project = ${Number(val).toFixed(2)} tCO2e`;
              lastVerified = now;
            } else if (val === 0 || val === '0') {
              status = 'REQUIRES';
              details = 'E_project is 0 - verify LCA components';
              issues.push({ type: 'warning', message: 'E_project is zero - verify all LCA emissions', section: check.section });
            } else {
              status = 'FAILED';
              details = 'E_project not calculated';
              issues.push({ type: 'error', message: 'Total LCA emissions (E_project) missing', section: check.section });
            }
            break;
          }
          
          case 'e_capture':
          case 'co2e_energy': {
            const param = paramMap.get('e_capture') || paramMap.get('co2e_energy');
            const val = getValue(param);
            if (val !== null && Number(val) >= 0) {
              status = 'PASSED';
              details = `${Number(val).toFixed(4)} tCO2e`;
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'Capture emissions not entered';
              issues.push({ type: 'warning', message: 'Capture emissions missing', section: check.section });
            }
            break;
          }
          
          case 'e_transport':
          case 'co2e_transport': {
            const param = paramMap.get('e_transport') || paramMap.get('co2e_transportation');
            const val = getValue(param);
            if (val !== null && Number(val) >= 0) {
              status = 'PASSED';
              details = `${Number(val).toFixed(4)} tCO2e`;
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'Transport emissions not entered';
              issues.push({ type: 'warning', message: 'Transport emissions missing', section: check.section });
            }
            break;
          }
          
          case 'e_injection': {
            const param = paramMap.get('e_injection');
            const val = getValue(param);
            if (val !== null && Number(val) >= 0) {
              status = 'PASSED';
              details = `${Number(val).toFixed(4)} tCO2e`;
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'Injection emissions not entered';
              issues.push({ type: 'warning', message: 'Injection emissions missing', section: check.section });
            }
            break;
          }
          
          case 'reversal_logged':
          case 'co2e_leakage': {
            const eReversal = paramMap.get('e_reversal') || paramMap.get('co2e_leakage');
            const val = getValue(eReversal);
            const hasReversalEvents = complianceDashboard?.checklist?.find((c: any) => c.requirement?.includes('Reversal'))?.passed;
            
            if (hasReversalEvents || (val !== null && Number(val) >= 0)) {
              status = 'PASSED';
              details = val !== null ? `${Number(val).toFixed(4)} tCO2e logged` : 'Events tracked';
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'No reversal events logged';
              issues.push({ type: 'info', message: 'Log any reversal events in Compliance module', section: check.section });
            }
            break;
          }
          
          case 'storage_permit': {
            const permit = paramMap.get('storage_permit_number');
            const val = getValue(permit);
            const hasPermit = complianceDashboard?.checklist?.find((c: any) => c.requirement?.includes('Storage'))?.passed;
            
            if (hasPermit || (val !== null && String(val).length >= 5)) {
              status = 'PASSED';
              details = val ? `Permit: ${val}` : 'Permit documented';
              lastVerified = now;
            } else {
              status = 'FAILED';
              details = 'Storage permit required';
              issues.push({ type: 'error', message: 'Storage permit documentation required', section: check.section });
            }
            break;
          }
          
          case 'f_eligible_source':
          case 'biogenic_fraction': {
            const fSource = paramMap.get('f_eligible_source') || paramMap.get('biogenic_fraction');
            const val = getValue(fSource);
            const hasRadiocarbon = complianceDashboard?.checklist?.find((c: any) => c.requirement?.includes('Radiocarbon') || c.requirement?.includes('14C'))?.passed;
            
            if (hasRadiocarbon || (val !== null && Number(val) > 0)) {
              status = 'PASSED';
              details = val !== null ? `F_eligible = ${(Number(val) * 100).toFixed(1)}%` : '14C analysis complete';
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'Radiocarbon (14C) analysis required';
              issues.push({ type: 'warning', message: 'Submit 14C radiocarbon analysis for source eligibility', section: check.section });
            }
            break;
          }
          
          case 'f_eligible_biomass': {
            const fBiomass = paramMap.get('f_eligible_biomass');
            const val = getValue(fBiomass);
            const hasBiomass = complianceDashboard?.checklist?.find((c: any) => c.requirement?.includes('Biomass'))?.passed;
            
            if (hasBiomass || (val !== null && Number(val) > 0)) {
              status = 'PASSED';
              details = val !== null ? `F_biomass = ${(Number(val) * 100).toFixed(1)}%` : 'Sustainability verified';
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'Biomass sustainability documentation needed';
              issues.push({ type: 'warning', message: 'Upload biomass sustainability certificates', section: check.section });
            }
            break;
          }
          
          case 'uncertainty':
          case 'measurement_error': {
            const uncertainty = paramMap.get('overall_uncertainty') || paramMap.get('measurement_error');
            const val = getValue(uncertainty);
            const hasUncertainty = complianceDashboard?.checklist?.find((c: any) => c.requirement?.includes('Uncertainty'))?.passed;
            
            if (hasUncertainty || (val !== null && Number(val) >= 0)) {
              status = 'PASSED';
              details = val !== null ? `±${Number(val).toFixed(2)}%` : 'Assessment complete';
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'Uncertainty quantification pending';
              issues.push({ type: 'info', message: 'Complete uncertainty assessment', section: check.section });
            }
            break;
          }
          
          case 'embodied_emissions':
          case 'co2e_embodied': {
            const eECO = paramMap.get('e_eco') || paramMap.get('co2e_embodied');
            const eMA = paramMap.get('e_ma');
            const ecoVal = getValue(eECO);
            const maVal = getValue(eMA);
            const hasEmbodied = complianceDashboard?.checklist?.find((c: any) => c.requirement?.includes('Embodied'))?.passed;
            
            if (hasEmbodied || (ecoVal !== null && Number(ecoVal) >= 0)) {
              status = 'PASSED';
              const total = (Number(ecoVal) || 0) + (Number(maVal) || 0);
              details = `E_ECO: ${(Number(ecoVal) || 0).toFixed(2)}, E_MA: ${(Number(maVal) || 0).toFixed(2)} tCO2e`;
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'Embodied emissions not documented';
              issues.push({ type: 'warning', message: 'Document embodied emissions (E_ECO, E_MA)', section: check.section });
            }
            break;
          }
          
          // 🔥 NEW: Released Emissions Check
          case 'e_released': {
            const eReleased = paramMap.get('e_released');
            const val = getValue(eReleased);
            
            if (val !== null && Number(val) >= 0) {
              status = 'PASSED';
              details = `${Number(val).toFixed(4)} tCO2e released`;
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'E_released not documented';
              issues.push({ type: 'warning', message: 'Document released emissions per Rule 4.4.4', section: check.section });
            }
            break;
          }
          
          // 🔥 NEW: CO2 Measurement Check
          case 'co2_measurement': {
            const mFluid = paramMap.get('m_fluid');
            const fCO2 = paramMap.get('f_co2') || paramMap.get('f_co2_mass_frac');
            const mVal = getValue(mFluid);
            const fVal = getValue(fCO2);
            
            if (mVal !== null && mVal > 0 && fVal !== null && fVal > 0) {
              status = 'PASSED';
              details = `m_fluid: ${Number(mVal).toFixed(2)} t, F_CO2: ${(Number(fVal) * 100).toFixed(1)}%`;
              lastVerified = now;
            } else if (mVal !== null && mVal > 0) {
              status = 'PASSED';
              details = `m_fluid: ${Number(mVal).toFixed(2)} t measured`;
              lastVerified = now;
            } else {
              status = 'REQUIRES';
              details = 'CO2 stream measurement pending';
              issues.push({ type: 'warning', message: 'Complete CO2 measurement (m_fluid, F_CO2)', section: check.section });
            }
            break;
          }
          
          case 'data_completeness': {
            // Check if we have the quality metrics already
            const cInjected = paramMap.get('c_injected') || paramMap.get('co2_captured');
            const hasCore = getValue(cInjected) !== null;
            
            if (qualityMetrics?.overall >= 95) {
              status = 'PASSED';
              details = `${qualityMetrics.overall}% complete`;
              lastVerified = now;
            } else if (qualityMetrics?.overall >= 80) {
              status = 'REQUIRES';
              details = `${qualityMetrics?.overall ?? 0}% - needs improvement`;
              issues.push({ type: 'warning', message: `Data completeness at ${qualityMetrics?.overall}%, target ≥95%`, section: check.section });
            } else if (hasCore) {
              status = 'REQUIRES';
              details = 'Core data present, checking coverage';
            } else {
              status = 'FAILED';
              details = 'Insufficient data coverage';
              issues.push({ type: 'error', message: 'Data completeness below threshold', section: check.section });
            }
            break;
          }
          
          case 'buffer_pool': {
            const buffer = paramMap.get('buffer_withholding') || paramMap.get('buffer_pool');
            const corcs = paramMap.get('corcs_net_removal') || paramMap.get('net_co2_removal');
            const val = getValue(buffer);
            const corcsVal = getValue(corcs);
            
            if (val !== null && Number(val) > 0) {
              status = 'PASSED';
              details = `${Number(val).toFixed(2)} tCO2 (5%)`;
              lastVerified = now;
            } else if (corcsVal !== null && Number(corcsVal) > 0) {
              // Calculate expected buffer
              const expectedBuffer = Number(corcsVal) * 0.05;
              status = 'PASSED';
              details = `Buffer: ${expectedBuffer.toFixed(2)} tCO2`;
              lastVerified = now;
            } else {
              status = 'PENDING';
              details = 'Calculated after CORCs determination';
            }
            break;
          }
          
          default:
            status = 'PENDING';
            details = 'Evaluation pending';
        }
        
        return {
          ...check,
          status,
          details,
          lastVerified,
        };
      });
      
      // Calculate compliance score
      const passedCount = dynamicChecklist.filter(c => c.status === 'PASSED').length;
      const score = dynamicChecklist.length > 0 ? Math.round((passedCount / dynamicChecklist.length) * 100) : 0;
      
      setComplianceChecklist(dynamicChecklist);
      setComplianceScore(score);
      setComplianceIssues(issues);
      
      console.log(`✅ Compliance checklist generated: ${passedCount}/${dynamicChecklist.length} passed (${score}%)`);
      
    } catch (error) {
      console.error('Error loading compliance checklist:', error);
    } finally {
      setComplianceLoading(false);
    }
  }, [qualityMetrics, reportdata]);

  useEffect(() => {
    fetchGetreportdata();
    fetchProjectInfo();
    loadDataQuality(); // Load data quality metrics
  }, []);
  
  // Load compliance checklist - trigger on multiple conditions
  useEffect(() => {
    // Load immediately on mount, and also when qualityMetrics or reportdata changes
    loadComplianceChecklist();
  }, [qualityMetrics, reportdata, loadComplianceChecklist]);
  
  // Note: compliance re-check on reportdata change is handled by the useEffect above
  // (loadComplianceChecklist already depends on [qualityMetrics, reportdata])

  // ✅ NEW: Function to run calculation engine
  const handleRunCalculation = async () => {
    try {
      setLoading(true);
      messageApi.loading({
        content: 'Running calculation engine...',
        key: 'calc-engine',
        duration: 0
      });

      console.log("🔄 Starting calculation engine...");
      const res = await CalculateEngine();
      
      if (res?.jobId) {
        localStorage.setItem("jobId", res.jobId);
        console.log("✅ Job ID stored:", res.jobId);
        
        messageApi.success({
          content: 'Calculation started! Fetching results...',
          key: 'calc-engine',
          duration: 2
        });

        // Wait for backend to process, then fetch results with retry
        const fetchWithRetry = async (retries = 3, delay = 2000) => {
          for (let i = 0; i < retries; i++) {
            await new Promise(resolve => setTimeout(resolve, delay));
            try {
              await fetchGetreportdata();
              return;
            } catch (err) {
              console.warn(`⚠️ Fetch attempt ${i + 1} failed, retrying...`);
            }
          }
        };
        fetchWithRetry();
      } else {
        throw new Error("No jobId received from calculation engine");
      }
    } catch (error: any) {
      console.error("❌ Error running calculation:", error);
      messageApi.error({
        content: `Calculation failed: ${error?.message || 'Unknown error'}`,
        key: 'calc-engine',
        duration: 5
      });
    } finally {
      setLoading(false);
    }
  };

  // 🎯 NEW: Helper function to format dates
 const formatDateRange = (startDate: string | Date, endDate: string | Date): string => {
  if (!startDate || !endDate) return "N/A";
  
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return "N/A";
  
  const startFormatted = start.toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric', 
    year: 'numeric' 
  });
  
  const endFormatted = end.toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric', 
    year: 'numeric' 
  });
  
  return `${startFormatted} - ${endFormatted}`;
};
  // Helper function to get icon for compliance check
  const getComplianceIcon = (iconType: string) => {
    const iconMap: Record<string, { icon: any; color: string; bg: string }> = {
      'lca': { icon: Activity, color: '#059669', bg: '#ECFDF5' },
      'reversal': { icon: AlertTriangle, color: '#DC2626', bg: '#FEF2F2' },
      'permit': { icon: FileCheck, color: '#2563EB', bg: '#EFF6FF' },
      'biomass': { icon: Leaf, color: '#16A34A', bg: '#F0FDF4' },
      'radiocarbon': { icon: FlaskConical, color: '#7C3AED', bg: '#F5F3FF' },
      'uncertainty': { icon: Gauge, color: '#EA580C', bg: '#FFF7ED' },
      'embodied': { icon: Database, color: '#0891B2', bg: '#ECFEFF' },
      'data': { icon: CheckCircle, color: '#059669', bg: '#ECFDF5' },
      'buffer': { icon: Shield, color: '#CA8A04', bg: '#FEFCE8' },
    };
    return iconMap[iconType] || iconMap['data'];
  };

  const handleDownloadpdf = () => {
    if (!reportdata || reportdata.length === 0) {
      messageApi.error("No data available to generate PDF");
      return;
    }
  
    setLoading(true);
    
    try {
      // Convert compliance checklist to PDF-friendly format
      const preChecklistData = (complianceChecklist || []).map(check => ({
        equipment: check.requirement,
        status: check.status,
        details: `${check.section}: ${check.details}`,
        lastVerified: check.lastVerified
      }));
      
      const exportData = {
        projectInfo: projectInfo,
        reportdata: reportdata,
        preChecklistData: preChecklistData
      };
  
      exportReportToPDF(exportData);
      
      messageApi.success("PDF downloaded successfully ✅");
    } catch (error) {
      console.error("Error generating PDF:", error);
      messageApi.error("Failed to generate PDF. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  //const handleDownloadcorc = async () => {
    //setCorcLoading(true);
    //try {
      //const fileUrl = "/reports/CORC-Report-Summary-GSC-DACCS.xlsx";
      //const link = document.createElement("a");
      //link.href = fileUrl;
      //link.download = "CORC-Report-Summary-GSC-DACCS.xlsx";
      //document.body.appendChild(link);
      //link.click();
      //document.body.removeChild(link);
      //message.success("CORC report downloaded ✅");
    //} catch (error) {
      //console.error("Error downloading CORC report:", error);
      //message.error("Failed to download CORC report ❌");
    //} finally {
      //setCorcLoading(false);
    //}
  //};

    return (
      <div style={{
        minHeight: '100vh',
        padding: 'clamp(16px, 3vw, 24px)',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        maxWidth: '100%',
        overflowX: 'hidden'
      }}>
      {contextHolder}
      
      {reportSource === 'backend' && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(24, 144, 255, 0.08) 0%, rgba(24, 144, 255, 0.02) 100%)',
          border: '2px solid rgba(24, 144, 255, 0.4)',
          borderRadius: 16,
          padding: '16px 20px',
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          color: '#096dd9'
        }}>
          <Info size={18} color="#1890ff" />
          <div style={{ fontSize: 13 }}>
            <strong>Using Backend Snapshot</strong> - Showing last saved data from database
          </div>
        </div>
      )}
      
      {/* Header */}
      <div style={{
        background: 'linear-gradient(to bottom right, #FFFFFF 0%, #FFFBF5 100%)',
        borderRadius: '24px',
        padding: '40px',
        marginBottom: '28px',
        boxShadow: '0 10px 40px rgba(255, 122, 26, 0.08), 0 2px 8px rgba(0,0,0,0.04)',
        border: '1px solid rgba(255, 122, 26, 0.1)',
        animation: 'slideDown 0.6s ease-out',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{
          position: 'absolute',
          top: -100,
          right: -100,
          width: 300,
          height: 300,
          background: 'radial-gradient(circle, rgba(255, 122, 26, 0.05) 0%, transparent 70%)',
          borderRadius: '50%'
        }}></div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 1 }}>
            <div>
              <h1 style={{ 
                margin: 0, 
                fontSize: '28px', 
                fontWeight: 800, 
                color: 'black',
                letterSpacing: '-0.5px'
              }}>
                Internal Verification Report
              </h1>
              <div style={{ marginTop: '10px', fontSize: '16px', color: '#8C8C8C', fontWeight: 500 }}>
                Sub-Project Carbon Analysis & Compliance
              </div>
            </div>
        </div>

        {/* Report Info Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '24px',
            marginTop: '36px',
            position: 'relative',
            zIndex: 1
          }}>
          {/* Card 1 - PROJECT NAME */}
          <div style={{
            background: 'linear-gradient(135deg, #FFF7E6 0%, #FFEDD5 100%)',
            borderRadius: '20px',
            padding: '28px',
            border: '2px solid #FFD591',
            position: 'relative',
            overflow: 'hidden',
            animation: 'slideUp 0.6s ease-out 0s both',
            transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
            boxShadow: '0 4px 20px rgba(255, 122, 26, 0.1)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-8px) scale(1.02)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(255, 122, 26, 0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0) scale(1)';
            e.currentTarget.style.boxShadow = '0 4px 20px rgba(255, 122, 26, 0.1)';
          }}>
            <div style={{
              position: 'absolute',
              top: -20,
              right: -20,
              width: 100,
              height: 100,
              background: '#FF7A1A',
              opacity: 0.08,
              borderRadius: '50%'
            }}></div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', position: 'relative' }}>
              <div style={{
                width: '52px',
                height: '52px',
                background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9F4D 100%)',
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 20px rgba(255, 122, 26, 0.3)'
              }}>
                <FileText size={26} color="white" strokeWidth={2.5} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', color: '#A16207', marginBottom: '8px', fontWeight: 800, letterSpacing: '1.2px' }}>PROJECT NAME</div>
                <div style={{ fontSize: '20px', color: '#1F2937', fontWeight: 900, marginBottom: '6px', letterSpacing: '-0.3px' }}>{projectInfo.name}</div>
                <div style={{ fontSize: '13px', color: '#78350F', fontWeight: 600 }}>Project Identifier</div>
              </div>
            </div>
          </div>

          {/* Card 2 - PERIOD (Start & End Date) */}
          <div style={{
            background: 'linear-gradient(135deg, #FFF1F0 0%, #FFE4E6 100%)',
            borderRadius: '20px',
            padding: '28px',
            border: '2px solid #FFCCC7',
            position: 'relative',
            overflow: 'hidden',
            animation: 'slideUp 0.6s ease-out 0.1s both',
            transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
            boxShadow: '0 4px 20px rgba(255, 77, 79, 0.1)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-8px) scale(1.02)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(255, 77, 79, 0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0) scale(1)';
            e.currentTarget.style.boxShadow = '0 4px 20px rgba(255, 77, 79, 0.1)';
          }}>
            <div style={{
              position: 'absolute',
              top: -20,
              right: -20,
              width: 100,
              height: 100,
              background: '#FF4D4F',
              opacity: 0.08,
              borderRadius: '50%'
            }}></div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', position: 'relative' }}>
              <div style={{
                width: '52px',
                height: '52px',
                background: 'linear-gradient(135deg, #FF4D4F 0%, #FF7875 100%)',
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 20px rgba(255, 77, 79, 0.3)'
              }}>
                <Calendar size={26} color="white" strokeWidth={2.5} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', color: '#991B1B', marginBottom: '8px', fontWeight: 800, letterSpacing: '1.2px' }}>PERIOD</div>
                <div style={{ fontSize: '20px', color: '#1F2937', fontWeight: 900, marginBottom: '6px', letterSpacing: '-0.3px' }}>{formatDateRange(projectInfo.startDate, projectInfo.endDate)}</div>
                <div style={{ fontSize: '13px', color: '#7F1D1D', fontWeight: 600 }}>Reporting Period</div>
              </div>
            </div>
          </div>

          {/* Card 3 */}
          <div style={{
            background: 'linear-gradient(135deg, #E6F7FF 0%, #DBEAFE 100%)',
            borderRadius: '20px',
            padding: '28px',
            border: '2px solid #91D5FF',
            position: 'relative',
            overflow: 'hidden',
            animation: 'slideUp 0.6s ease-out 0.2s both',
            transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
            boxShadow: '0 4px 20px rgba(24, 144, 255, 0.1)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-8px) scale(1.02)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(24, 144, 255, 0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0) scale(1)';
            e.currentTarget.style.boxShadow = '0 4px 20px rgba(24, 144, 255, 0.1)';
          }}>
            <div style={{
              position: 'absolute',
              top: -20,
              right: -20,
              width: 100,
              height: 100,
              background: '#1890FF',
              opacity: 0.08,
              borderRadius: '50%'
            }}></div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', position: 'relative' }}>
              <div style={{
                width: '52px',
                height: '52px',
                background: 'linear-gradient(135deg, #1890FF 0%, #40A9FF 100%)',
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 20px rgba(24, 144, 255, 0.3)'
              }}>
                <Award size={26} color="white" strokeWidth={2.5} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', color: '#1E40AF', marginBottom: '8px', fontWeight: 800, letterSpacing: '1.2px' }}>QA SCORE</div>
                <div style={{ fontSize: '20px', color: '#1F2937', fontWeight: 900, marginBottom: '6px', letterSpacing: '-0.3px' }}>{qualityMetrics?.overall != null ? `${qualityMetrics.overall}%` : '—'}</div>
                <div style={{ fontSize: '13px', color: '#1E3A8A', fontWeight: 600 }}>Internal QA score</div>
              </div>
            </div>
          </div>

          {/* Card 4 - VERIFIED (Current Date) */}
          <div style={{
            background: 'linear-gradient(135deg, #FFF7E6 0%, #FFEDD5 100%)',
            borderRadius: '20px',
            padding: '28px',
            border: '2px solid #FFD591',
            position: 'relative',
            overflow: 'hidden',
            animation: 'slideUp 0.6s ease-out 0.3s both',
            transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
            boxShadow: '0 4px 20px rgba(255, 122, 26, 0.1)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-8px) scale(1.02)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(255, 122, 26, 0.2)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0) scale(1)';
            e.currentTarget.style.boxShadow = '0 4px 20px rgba(255, 122, 26, 0.1)';
          }}>
            <div style={{
              position: 'absolute',
              top: -20,
              right: -20,
              width: 100,
              height: 100,
              background: '#FF7A1A',
              opacity: 0.08,
              borderRadius: '50%'
            }}></div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', position: 'relative' }}>
              <div style={{
                width: '52px',
                height: '52px',
                background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9F4D 100%)',
                borderRadius: '14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 20px rgba(255, 122, 26, 0.3)'
              }}>
                <CheckCircle size={26} color="white" strokeWidth={2.5} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', color: '#A16207', marginBottom: '8px', fontWeight: 800, letterSpacing: '1.2px' }}>VERIFIED</div>
                <div style={{ fontSize: '20px', color: '#1F2937', fontWeight: 900, marginBottom: '6px', letterSpacing: '-0.3px' }}>{projectInfo.currentDate}</div>
                <div style={{ fontSize: '13px', color: '#78350F', fontWeight: 600 }}>Verification Date</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Metrics Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '28px',
          marginBottom: '28px'
        }}>
        {reportdata.map((item, index) => (
          <div key={index} style={{
            background: 'linear-gradient(to bottom right, #FFFFFF 0%, #FFFBF5 100%)',
            borderRadius: '24px',
            padding: '32px',
            boxShadow: '0 10px 40px rgba(255, 122, 26, 0.08)',
            position: 'relative',
            overflow: 'hidden',
            border: '1px solid rgba(255, 122, 26, 0.1)',
            animation: `scaleIn 0.5s ease-out ${index * 0.1}s both`,
            transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-10px) scale(1.03)';
            e.currentTarget.style.boxShadow = '0 20px 60px rgba(255, 122, 26, 0.15)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0) scale(1)';
            e.currentTarget.style.boxShadow = '0 10px 40px rgba(255, 122, 26, 0.08)';
          }}>
            <div style={{
              position: 'absolute',
              top: -50,
              right: -50,
              width: 180,
              height: 180,
              background: 'radial-gradient(circle, rgba(255, 122, 26, 0.12) 0%, transparent 70%)',
            }}></div>
            <div style={{ position: 'relative' }}>
              {getIcon(index)}
              <div style={{ 
                fontSize: '11px', 
                color: '#A16207', 
                marginBottom: '10px', 
                fontWeight: 800, 
                letterSpacing: '1.5px', 
                textTransform: 'uppercase'
              }}>
                {item.calculation_step?.replace(/_/g, " ")}
              </div>
              <div style={{ fontSize: '40px', fontWeight: 900, color: '#1F2937', marginBottom: '8px', lineHeight: 1, letterSpacing: '-1px' }}>
                {Number(item.calculated_value).toFixed(2)}
                <span style={{ fontSize: '20px', color: '#9CA3AF', fontWeight: 600, marginLeft: '8px' }}>{item.unit}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Pre-Certification Checklist - DYNAMIC based on Puro/Isometric methodology */}
      <div style={{
        background: 'linear-gradient(to bottom right, #FFFFFF 0%, #FFFBF5 100%)',
        borderRadius: '24px',
        padding: '40px',
        marginBottom: '28px',
        boxShadow: '0 10px 40px rgba(255, 122, 26, 0.08)',
        border: '1px solid rgba(255, 122, 26, 0.1)',
        animation: 'fadeIn 0.8s ease-out'
      }}>
        {/* Header with Score */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
          <div>
            <h2 style={{ 
              margin: '0 0 14px 0', 
              fontSize: '28px', 
              fontWeight: 800, 
              color: '#1F1F1F',
              letterSpacing: '-0.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '12px'
            }}>
              <SafetyCertificateOutlined style={{ color: '#FF7A1A', fontSize: '32px' }} />
              {(typeof window !== 'undefined' && localStorage.getItem('selectedRegistry') === 'Isometric') ? 'Isometric' : 'Puro GSC 2024'} Compliance Checklist
            </h2>
            <div style={{ fontSize: '16px', color: '#8C8C8C', fontWeight: 500 }}>
              Verify all methodology requirements before certification submission
            </div>
          </div>
          
          {/* Compliance Score Circle */}
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '16px 24px',
            background: complianceScore >= 80 ? 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)' : 
                        complianceScore >= 50 ? 'linear-gradient(135deg, #FFF7E6 0%, #FFEDD5 100%)' :
                        'linear-gradient(135deg, #FEF2F2 0%, #FEE2E2 100%)',
            borderRadius: '16px',
            border: `2px solid ${complianceScore >= 80 ? '#10B981' : complianceScore >= 50 ? '#F59E0B' : '#EF4444'}`,
            minWidth: '140px'
          }}>
            <div style={{ 
              fontSize: '36px', 
              fontWeight: 900, 
              color: complianceScore >= 80 ? '#059669' : complianceScore >= 50 ? '#D97706' : '#DC2626',
              lineHeight: 1
            }}>
              {complianceLoading ? '...' : `${complianceScore}%`}
            </div>
            <div style={{ 
              fontSize: '12px', 
              fontWeight: 700, 
              color: complianceScore >= 80 ? '#059669' : complianceScore >= 50 ? '#D97706' : '#DC2626',
              textTransform: 'uppercase',
              letterSpacing: '1px',
              marginTop: '4px'
            }}>
              {complianceScore >= 80 ? 'COMPLIANT' : complianceScore >= 50 ? 'PARTIAL' : 'NEEDS WORK'}
            </div>
          </div>
        </div>

        {/* Dynamic Issues/Warnings */}
        {complianceIssues.length > 0 && (
          <div style={{ marginBottom: '32px' }}>
            {complianceIssues.slice(0, 5).map((issue, idx) => {
              const colors = {
                error: { bg: '#FEF2F2', border: '#FCA5A5', left: '#EF4444', icon: '#EF4444', text: '#991B1B' },
                warning: { bg: '#FFF7ED', border: '#FDBA74', left: '#F59E0B', icon: '#F59E0B', text: '#92400E' },
                info: { bg: '#EFF6FF', border: '#93C5FD', left: '#3B82F6', icon: '#3B82F6', text: '#1E40AF' },
              };
              const c = colors[issue.type];
              
              return (
                <div key={idx} style={{
                  background: `linear-gradient(135deg, ${c.bg} 0%, white 100%)`,
                  border: `2px solid ${c.border}`,
                  borderLeft: `6px solid ${c.left}`,
                  borderRadius: '16px',
                  padding: '16px 20px',
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  animation: `slideRight 0.5s ease-out ${idx * 0.1}s both`,
                  transition: 'all 0.3s ease'
                }}>
                  <div style={{
                    width: '36px',
                    height: '36px',
                    background: `linear-gradient(135deg, ${c.icon} 0%, ${c.icon}99 100%)`,
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    {issue.type === 'error' ? <CloseSquareOutlined style={{ color: 'white', fontSize: '18px' }} /> :
                     issue.type === 'warning' ? <ExclamationCircleOutlined style={{ color: 'white', fontSize: '18px' }} /> :
                     <ExclamationCircleOutlined style={{ color: 'white', fontSize: '18px' }} />}
                  </div>
                  <div style={{ flex: 1 }}>
                    <span style={{ fontSize: '14px', color: c.text, fontWeight: 600 }}>
                      <strong>{issue.section}:</strong> {issue.message}
                    </span>
                  </div>
                </div>
              );
            })}
            {complianceIssues.length > 5 && (
              <div style={{ fontSize: '13px', color: '#6B7280', fontStyle: 'italic', marginTop: '8px', paddingLeft: '8px' }}>
                + {complianceIssues.length - 5} more issues to address
              </div>
            )}
          </div>
        )}
        
        {/* All Checks Passed Message */}
        {complianceIssues.length === 0 && complianceChecklist.length > 0 && (
          <div style={{
            background: 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)',
            border: '2px solid #10B981',
            borderRadius: '16px',
            padding: '20px 24px',
            marginBottom: '32px',
            display: 'flex',
            alignItems: 'center',
            gap: '16px'
          }}>
            <CheckCircle size={32} color="#059669" />
            <div>
              <div style={{ fontSize: '16px', fontWeight: 700, color: '#059669' }}>
                All Compliance Checks Passed! ✓
              </div>
              <div style={{ fontSize: '14px', color: '#065F46' }}>
                Your project meets all methodology requirements for certification.
              </div>
            </div>
          </div>
        )}

        {/* Checklist Table */}
        <div style={{ 
          overflowX: 'auto',
          borderRadius: '16px',
          border: '1px solid rgba(255, 122, 26, 0.1)'
        }}>
          {complianceLoading ? (
            <div style={{ padding: '60px', textAlign: 'center' }}>
              <Spin size="large" />
              <div style={{ marginTop: '16px', color: '#6B7280', fontWeight: 600 }}>Loading compliance checks...</div>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
              <thead>
                <tr style={{ 
                  background: 'linear-gradient(135deg, #FFF7E6 0%, #FFEDD5 100%)'
                }}>
                  <th style={{ 
                    padding: '20px 24px', 
                    textAlign: 'left', 
                    fontSize: '12px', 
                    fontWeight: 900, 
                    color: '#A16207', 
                    letterSpacing: '1.5px',
                    borderBottom: '3px solid #FFD591',
                    width: '40%'
                  }}>REQUIREMENT</th>
                  <th style={{ 
                    padding: '20px 24px', 
                    textAlign: 'left', 
                    fontSize: '12px', 
                    fontWeight: 900, 
                    color: '#A16207', 
                    letterSpacing: '1.5px',
                    borderBottom: '3px solid #FFD591',
                    width: '12%'
                  }}>SECTION</th>
                  <th style={{ 
                    padding: '20px 24px', 
                    textAlign: 'center', 
                    fontSize: '12px', 
                    fontWeight: 900, 
                    color: '#A16207', 
                    letterSpacing: '1.5px',
                    borderBottom: '3px solid #FFD591',
                    width: '12%'
                  }}>STATUS</th>
                  <th style={{ 
                    padding: '20px 24px', 
                    textAlign: 'left', 
                    fontSize: '12px', 
                    fontWeight: 900, 
                    color: '#A16207', 
                    letterSpacing: '1.5px',
                    borderBottom: '3px solid #FFD591',
                    width: '26%'
                  }}>DETAILS</th>
                  <th style={{ 
                    padding: '20px 24px', 
                    textAlign: 'right', 
                    fontSize: '12px', 
                    fontWeight: 900, 
                    color: '#A16207', 
                    letterSpacing: '1.5px',
                    borderBottom: '3px solid #FFD591',
                    width: '10%'
                  }}>VERIFIED</th>
                </tr>
              </thead>
              <tbody>
                {complianceChecklist.map((item, index) => {
                  const iconConfig = getComplianceIcon(item.icon);
                  const IconComponent = iconConfig.icon;
                  const statusColors: Record<string, { bg: string; color: string; border: string }> = {
                    'PASSED': { bg: '#ECFDF5', color: '#059669', border: '#10B981' },
                    'REQUIRES': { bg: '#FFF7E6', color: '#D97706', border: '#F59E0B' },
                    'FAILED': { bg: '#FEF2F2', color: '#DC2626', border: '#EF4444' },
                    'PENDING': { bg: '#F3F4F6', color: '#6B7280', border: '#9CA3AF' },
                  };
                  const sc = statusColors[item.status] || statusColors['PENDING'];
                  
                  return (
                    <tr key={item.id} style={{
                      backgroundColor: index % 2 === 0 ? '#FFFBF5' : '#FFFFFF',
                      transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                      animation: `fadeIn 0.5s ease-out ${index * 0.05}s both`,
                      borderBottom: index < complianceChecklist.length - 1 ? '1px solid rgba(255, 122, 26, 0.08)' : 'none'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#FFF7E6';
                      e.currentTarget.style.transform = 'scale(1.005)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = index % 2 === 0 ? '#FFFBF5' : '#FFFFFF';
                      e.currentTarget.style.transform = 'scale(1)';
                    }}>
                      <td style={{ padding: '18px 24px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{
                            width: '36px',
                            height: '36px',
                            background: iconConfig.bg,
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            <IconComponent size={18} color={iconConfig.color} />
                          </div>
                          <span style={{ fontSize: '14px', color: '#1F2937', fontWeight: 600 }}>
                            {item.requirement}
                          </span>
                        </div>
                      </td>
                      <td style={{ padding: '18px 24px' }}>
                        <span style={{ 
                          fontSize: '12px', 
                          color: '#6B7280', 
                          fontWeight: 600,
                          fontFamily: 'monospace',
                          background: '#F3F4F6',
                          padding: '4px 8px',
                          borderRadius: '4px'
                        }}>
                          {item.section}
                        </span>
                      </td>
                      <td style={{ padding: '18px 24px', textAlign: 'center' }}>
                        <span style={{
                          padding: '8px 16px',
                          borderRadius: '8px',
                          fontSize: '11px',
                          fontWeight: 800,
                          letterSpacing: '0.8px',
                          backgroundColor: sc.bg,
                          color: sc.color,
                          border: `2px solid ${sc.border}`,
                          display: 'inline-block'
                        }}>
                          {item.status}
                        </span>
                      </td>
                      <td style={{ padding: '18px 24px', fontSize: '13px', color: '#6B7280', fontWeight: 500 }}>
                        {item.details}
                      </td>
                      <td style={{ padding: '18px 24px', textAlign: 'right', fontSize: '12px', color: '#9CA3AF' }}>
                        {item.lastVerified || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        
        {/* Refresh Button */}
        <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            onClick={() => loadComplianceChecklist()}
            disabled={complianceLoading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 20px',
              borderRadius: '10px',
              border: '2px solid #E5E7EB',
              backgroundColor: 'white',
              fontSize: '14px',
              cursor: complianceLoading ? 'not-allowed' : 'pointer',
              color: '#6B7280',
              fontWeight: 600,
              transition: 'all 0.3s ease'
            }}
          >
            <ReloadOutlined spin={complianceLoading} />
            Refresh Compliance Check
          </button>
        </div>
      </div>

      {/* Calculation Results Table */}
      <div style={{
        background: 'linear-gradient(to bottom right, #FFFFFF 0%, #FFFBF5 100%)',
        borderRadius: '24px',
        padding: '40px',
        marginBottom: '28px',
        boxShadow: '0 10px 40px rgba(255, 122, 26, 0.08)',
        border: '1px solid rgba(255, 122, 26, 0.1)',
        animation: 'fadeIn 1s ease-out'
      }}>
        <h2 style={{ margin: '0 0 14px 0', fontSize: '28px', fontWeight: 800, color: '#1F1F1F', letterSpacing: '-0.5px' }}>
          Calculation Results
        </h2>
        <div style={{ fontSize: '16px', color: '#8C8C8C', marginBottom: '32px', fontWeight: 500 }}>
          All lifecycle stages assessed using default methodology
        </div>

        <div style={{ 
          overflowX: 'auto',
          borderRadius: '16px',
          border: '1px solid rgba(255, 122, 26, 0.1)'
        }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead>
              <tr style={{ background: 'linear-gradient(135deg, #FFF7E6 0%, #FFEDD5 100%)' }}>
                <th style={{ padding: '20px 24px', textAlign: 'left', fontSize: '12px', fontWeight: 900, color: '#A16207', borderBottom: '3px solid #FFD591', letterSpacing: '1.5px' }}>PARAMETER</th>
                <th style={{ padding: '20px 24px', textAlign: 'left', fontSize: '12px', fontWeight: 900, color: '#A16207', borderBottom: '3px solid #FFD591', letterSpacing: '1.5px' }}>FORMULA</th>
                <th style={{ padding: '20px 24px', textAlign: 'right', fontSize: '12px', fontWeight: 900, color: '#A16207', borderBottom: '3px solid #FFD591', letterSpacing: '1.5px' }}>RESULT (tCO₂e)</th>
                <th style={{ padding: '20px 24px', textAlign: 'right', fontSize: '12px', fontWeight: 900, color: '#A16207', borderBottom: '3px solid #FFD591', letterSpacing: '1.5px' }}>UNIT</th>
              </tr>
            </thead>
            <tbody>
              {reportdata.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ 
                    padding: '60px 24px', 
                    textAlign: 'center',
                    backgroundColor: '#FFF7E6'
                  }}>
                    <div style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '20px'
                    }}>
                      <AlertTriangle size={48} color="#F59E0B" />
                      <div style={{ fontSize: '18px', fontWeight: 700, color: '#1F2937' }}>
                        No Calculation Results Available
                      </div>
                      <div style={{ fontSize: '14px', color: '#6B7280', maxWidth: '500px' }}>
                        Please run the calculation engine first to generate lifecycle assessment results. 
                        Make sure you have completed Data Validation and Data Monitoring steps.
                      </div>
                      <button
                        onClick={handleRunCalculation}
                        disabled={loading}
                        style={{
                          padding: '14px 32px',
                          borderRadius: '12px',
                          border: 'none',
                          background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)',
                          color: 'white',
                          fontSize: '15px',
                          fontWeight: 700,
                          cursor: loading ? 'not-allowed' : 'pointer',
                          transition: 'all 0.3s ease',
                          opacity: loading ? 0.6 : 1,
                          boxShadow: '0 4px 12px rgba(255, 122, 26, 0.3)'
                        }}
                        onMouseEnter={(e) => {
                          if (!loading) {
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.boxShadow = '0 6px 20px rgba(255, 122, 26, 0.4)';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!loading) {
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.boxShadow = '0 4px 12px rgba(255, 122, 26, 0.3)';
                          }
                        }}
                      >
                        {loading ? '⏳ Running Calculation...' : '🚀 Run Calculation Engine'}
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                reportdata.map((item, index) => {
                let bgColor = "#FFFFFF";
                
                if (index === 1) bgColor = "rgba(223, 118, 38, 0.08)";
                if (index === 2) bgColor = "rgba(91, 185, 109, 0.08)";

                return (
                  <tr key={index} style={{
                    backgroundColor: bgColor,
                    transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                    animation: `slideUp 0.5s ease-out ${index * 0.1}s both`,
                    borderBottom: index < reportdata.length - 1 ? '1px solid rgba(255, 122, 26, 0.08)' : 'none'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'scale(1.01)';
                    e.currentTarget.style.boxShadow = '0 4px 12px rgba(255, 122, 26, 0.1)';
                    e.currentTarget.style.backgroundColor = '#FFF7E6';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'scale(1)';
                    e.currentTarget.style.boxShadow = 'none';
                    e.currentTarget.style.backgroundColor = bgColor;
                  }}>
                    <td style={{
                      padding: '24px',
                      fontSize: '15px',
                      color: '#1F2937',
                      fontWeight: 800,
                      textTransform: 'capitalize'
                    }}>
                      {item.calculation_step?.replace(/_/g, " ")}
                    </td>
                    <td style={{
                      padding: '24px',
                      fontSize: '13px',
                      color: '#6B7280',
                      fontFamily: 'monospace',
                      fontWeight: 600
                    }}>
                      {item.formula_used}
                    </td>
                    <td style={{
                      padding: '24px',
                      fontSize: '18px',
                      color: '#1F2937',
                      textAlign: 'right',
                      fontWeight: 900
                    }}>
                      {item.calculated_value}
                    </td>
                    <td style={{
                      padding: '24px',
                      textAlign: 'right'
                    }}>
                      <span style={{
                        padding: '10px 20px',
                        borderRadius: '10px',
                        fontSize: '12px',
                        fontWeight: 800,
                        letterSpacing: '0.8px',
                        background: 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)',
                        color: '#059669',
                        border: '2px solid #10B981',
                        boxShadow: '0 2px 8px rgba(16, 185, 129, 0.2)'
                      }}>
                        {item.unit}
                      </span>
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Internal DAPSI Chart */}
      <div style={{
        background: 'linear-gradient(to bottom right, #FFFFFF 0%, #FFFBF5 100%)',
        borderRadius: '24px',
        padding: '40px',
        marginBottom: '28px',
        boxShadow: '0 10px 40px rgba(255, 122, 26, 0.08)',
        border: '1px solid rgba(255, 122, 26, 0.1)',
        animation: 'fadeIn 1.2s ease-out'
      }}>
        <h2 style={{ margin: '0 0 36px 0', fontSize: '28px', fontWeight: 800, color: '#1F1F1F', letterSpacing: '-0.5px' }}>
          Internal DAPSI - Life Cycle Assessment Breakdown
        </h2>
        <ResponsiveContainer width="100%" height={480}>
          <BarChart
            data={reportdata}
            margin={{ top: 30, right: 40, left: 30, bottom: 10 }}
          >
            <defs>
              <linearGradient id="greenGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity={1} />
                <stop offset="100%" stopColor="#34D399" stopOpacity={0.85} />
              </linearGradient>
              <linearGradient id="redGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#EF4444" stopOpacity={1} />
                <stop offset="100%" stopColor="#F87171" stopOpacity={0.85} />
              </linearGradient>
              <linearGradient id="orangeGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FF7A1A" stopOpacity={1} />
                <stop offset="100%" stopColor="#FB923C" stopOpacity={0.85} />
              </linearGradient>
              <linearGradient id="blueGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3B82F6" stopOpacity={1} />
                <stop offset="100%" stopColor="#60A5FA" stopOpacity={0.85} />
              </linearGradient>
            </defs>

            <CartesianGrid 
              strokeDasharray="3 3" 
              stroke="rgba(255, 122, 26, 0.1)" 
              vertical={false}
              strokeWidth={1.5}
            />

            <XAxis
              dataKey="calculation_step"
              tickFormatter={(value) =>
                value
                  .replace(/_/g, " ")
                  .replace(/\b\w/g, (char: string) => char.toUpperCase())
              }
              tick={{ fontSize: 13, fill: "#6B7280", fontWeight: 700 }}
              axisLine={{ stroke: "#E5E7EB", strokeWidth: 2 }}
              tickLine={false}
              height={60}
            />

            <YAxis
              tick={{ fontSize: 13, fill: "#6B7280", fontWeight: 700 }}
              axisLine={{ stroke: "#E5E7EB", strokeWidth: 2 }}
              tickLine={false}
              label={{
                value: "Calculated Value",
                angle: -90,
                position: "insideLeft",
                style: { fontSize: 14, fill: "#374151", fontWeight: 800 },
              }}
            />

            <Tooltip
              contentStyle={{
                backgroundColor: "#FFFFFF",
                border: "2px solid rgba(255, 122, 26, 0.2)",
                borderRadius: "16px",
                fontSize: "14px",
                boxShadow: "0 10px 30px rgba(255, 122, 26, 0.15)",
                padding: "16px 20px",
                fontWeight: 700
              }}
              cursor={{ fill: "rgba(255, 122, 26, 0.05)" }}
              formatter={(value, name, props) => [
                `${value} ${props.payload.unit}`,
                "Value"
              ]}
              labelFormatter={(label) => label.replace(/_/g, " ")}
              labelStyle={{ fontWeight: 900, color: "#1F2937", marginBottom: "8px" }}
            />

            <Bar 
              dataKey="calculated_value" 
              radius={[12, 12, 0, 0]} 
              maxBarSize={80}
            >
              {reportdata.map((entry, index) => (
                <Cell
                  key={`cell-${index}`}
                  fill={
                    index === 0
                      ? "url(#greenGradient)"
                      : index === 1
                      ? "url(#redGradient)"
                      : index === 2
                      ? "url(#orangeGradient)"
                      : "url(#blueGradient)"
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Isometric Verification Status - only shown for Isometric registry */}
      {(() => {
        const currentRegistry = typeof window !== 'undefined' ? localStorage.getItem("selectedRegistry") : null;
        if (currentRegistry?.toLowerCase() !== 'isometric') return null;
        let orgData = null;
        try { orgData = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem("isometricOrganisation") || 'null') : null; } catch { orgData = null; }
        const isConnected = !!orgData;
        return (
          <>
            <div style={{
              background: 'linear-gradient(135deg, #f0f9ff 0%, #e8f4fd 100%)',
              borderRadius: 20,
              padding: 'clamp(20px, 3vw, 32px)',
              border: '2px solid #bae6fd',
              animation: 'fadeIn 1.2s ease-out',
              marginBottom: 24
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <RocketOutlined style={{ color: 'white', fontSize: 22 }} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontWeight: 800, color: '#1e293b', fontSize: 18 }}>Isometric Integration</h3>
                    <p style={{ margin: 0, color: '#64748b', fontSize: 13 }}>
                      {orgData ? `Connected: ${orgData.name} (${orgData.id})` : 'Configure connection in Isometric Registry step'}
                    </p>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
                <div style={{ flex: 1, minWidth: 200, background: 'white', borderRadius: 12, padding: 16, border: '1px solid #e2e8f0' }}>
                  <p style={{ margin: 0, color: '#64748b', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>CONNECTION</p>
                  <p style={{ margin: '6px 0 0', fontWeight: 700, fontSize: 15, color: isConnected ? '#22c55e' : '#f59e0b' }}>
                    {isConnected ? '● Connected' : '○ Not Connected'}
                  </p>
                </div>
                <div style={{ flex: 1, minWidth: 200, background: 'white', borderRadius: 12, padding: 16, border: '1px solid #e2e8f0' }}>
                  <p style={{ margin: 0, color: '#64748b', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>STATUS</p>
                  <p style={{ margin: '6px 0 0', fontWeight: 700, fontSize: 15, color: '#1e293b' }}>
                    Ready for submission
                  </p>
                </div>
                <div style={{ flex: 1, minWidth: 200, background: 'white', borderRadius: 12, padding: 16, border: '1px solid #e2e8f0' }}>
                  <p style={{ margin: 0, color: '#64748b', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>WORKFLOW</p>
                  <p style={{ margin: '6px 0 0', fontWeight: 700, fontSize: 15, color: '#64748b' }}>
                    Source → Datapoints → Components → Removal → GHG → Submit
                  </p>
                </div>
              </div>
              {/* Proceed to Isometric Registry Button */}
              <button
                onClick={() => {
                  if (!isConnected) {
                    messageApi.warning('Please connect to Isometric first via the Isometric Registry step');
                    return;
                  }
                  setCurrent(8);
                }}
                style={{
                  width: '100%',
                  padding: '16px 32px',
                  borderRadius: 14,
                  border: 'none',
                  background: isConnected 
                    ? 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)'
                    : 'linear-gradient(135deg, #94a3b8 0%, #cbd5e1 100%)',
                  fontSize: 16,
                  fontWeight: 800,
                  cursor: isConnected ? 'pointer' : 'not-allowed',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  transition: 'all 0.3s ease',
                  boxShadow: isConnected 
                    ? '0 8px 24px rgba(59, 130, 246, 0.35)'
                    : '0 4px 12px rgba(148, 163, 184, 0.2)',
                  letterSpacing: '0.3px'
                }}
                onMouseEnter={(e) => {
                  if (isConnected) {
                    e.currentTarget.style.transform = 'translateY(-3px)';
                    e.currentTarget.style.boxShadow = '0 16px 40px rgba(59, 130, 246, 0.45)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (isConnected) {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = '0 8px 24px rgba(59, 130, 246, 0.35)';
                  }
                }}
              >
                <Send size={20} strokeWidth={2.5} />
                Proceed to Isometric Registry
              </button>
            </div>
          </>
        );
      })()}

      {/* Action Buttons */}
      <div style={{
        display: 'flex',
        gap: '24px',
        justifyContent: 'flex-end',
        animation: 'fadeIn 1.4s ease-out'
      }}>
        {/* Download Report Button */}
        <button 
          disabled={loading}
          onClick={handleDownloadpdf}
          style={{
            padding: '18px 36px',
            borderRadius: '16px',
            border: 'none',
            background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9F4D 100%)',
            fontSize: '15px',
            fontWeight: 800,
            cursor: loading ? 'not-allowed' : 'pointer',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
            boxShadow: '0 8px 24px rgba(255, 122, 26, 0.35)',
            opacity: loading ? 0.6 : 1
          }}
          onMouseEnter={(e) => {
            if (!loading) {
              e.currentTarget.style.transform = 'translateY(-4px)';
              e.currentTarget.style.boxShadow = '0 16px 40px rgba(255, 122, 26, 0.45)';
            }
          }}
          onMouseLeave={(e) => {
            if (!loading) {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 8px 24px rgba(255, 122, 26, 0.35)';
            }
          }}>
          <Download size={22} strokeWidth={2.5} />
          {loading ? 'Generating PDF...' : 'Download Internal Verification Report'}
        </button>
      </div>

      <style>{`
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateY(20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes slideRight {
          from {
            opacity: 0;
            transform: translateX(-20px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }

        @keyframes scaleIn {
          from {
            opacity: 0;
            transform: scale(0.95);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }

        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
};

export default ReportGeneration;
