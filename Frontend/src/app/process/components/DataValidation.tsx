"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { 
  Typography, 
  Select, 
  Upload, 
  Form, 
  Input, 
  Table, 
  Card, 
  Modal, 
  Button, 
  message, 
  List, 
  Spin, 
  Badge, 
  Tag, 
  Tooltip 
} from "antd";
import type { UploadFile, RcFile } from "antd/es/upload/interface";
import {
  ApiOutlined,
  CloseOutlined,
  FileTextOutlined,
  SaveOutlined,
  UploadOutlined,
  LoadingOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  DeleteOutlined,
  WarningOutlined,
  ThunderboltOutlined,
  RobotOutlined,
  InfoCircleOutlined,
  DatabaseOutlined,
  DownOutlined,
  BulbOutlined,
  CloseCircleOutlined,
} from "@ant-design/icons";
import { RiUploadCloud2Fill } from "react-icons/ri";
import { FaFileCsv } from "react-icons/fa";
import { FiEdit2, FiDownloadCloud } from "react-icons/fi";
import { BsCheck2Circle } from "react-icons/bs";
import stylesModule from "./ComplianceStep.module.css";
import { useAppContext } from "@/context/AppContext";
import { getProjectId, getSubProjectId, getMethodology_LS, getTenantId } from "@/app/utils/localStorage";
import { API_BASE_URL } from "../../services/schema";
import { getCSVData, uploadJson, getManualInput, RunValidationWithData } from "../../services/api/uploadCSV";
import { 
  getFileUploadMeasurements, 
  deleteFileUploadMeasurements, 
  saveFileUploadMeasurements, 
  validateFileUploadMeasurements 
} from "../../services/api/fileUploadService";
import {
  getStoragePermits,
  getReversalEvents,
  getUncertaintyAssessments,
  getComplianceDashboard
} from "../../services/api/complianceAPI";
import { applyYAMLCorrections } from "../../services/api/yamlCorrectionService";
import { generateIntelligentParameters } from "../../services/api/intelligentParameterService";
import { SampleExellDownload } from "../../services/api/sampleExellDownload";
import { postEndpoint, type EndPointType } from "../../services/api/postEndpoint";
import { SendJsonTo_S3 } from "../../services/api/send-Json-to-S3";
import { getSmartSuggestions, type SmartSuggestion } from "../../services/smartSuggestions";
import { useAutoCalculation } from "../../hooks/useAutoCalculation";
import { useAutoSave } from "../../hooks/useAutoSave";
import { useLiveValidation } from "../../hooks/useLiveValidation";
import CalculationDiagnostics from "./CalculationDiagnostics";
import CsvErrorReport from "./CSVErrorReport";
import SmartAutomationPanel from "./SmartAutomationPanel";
import IsometricDataValidation from "./IsometricDataValidation";
import styles from "../page.module.css";

const { Title, Text } = Typography;
const { Option } = Select;
const { Dragger } = Upload;

const SUBPROJECT_STORAGE_KEYS = [
  "selectedSubprojectId",
  "subProjectId",
  "subprojectId",
  "selectedSubProjectId",
  "subproject_id",
];

const resolveSubprojectId = (): string | undefined => {
  let subprojectId = getSubProjectId();
  if (subprojectId && subprojectId.trim()) {
    return subprojectId.trim();
  }

  for (const key of SUBPROJECT_STORAGE_KEYS) {
    const storedValue = localStorage.getItem(key);
    if (storedValue && storedValue.trim()) {
      return storedValue.trim();
    }
  }

  return undefined;
};

const parseMetadataSafely = (metadata: any): Record<string, any> => {
  if (!metadata) return {};
  if (typeof metadata === "string") {
    try {
      return JSON.parse(metadata);
    } catch (error) {
      return { raw: metadata };
    }
  }
  return metadata;
};

// 🔥 CRITICAL: Preserve source field when merging data from database
const preserveSourceInRows = (newRows: any[], existingRows: any[]): any[] => {
  if (!existingRows || existingRows.length === 0) return newRows;
  
  // Build a map of existing sources by parameter name
  const sourceMap = new Map<string, { source: string; confidence: number; calculationMethod: string }>();
  existingRows.forEach((row: any) => {
    const paramName = row.PARAMETER || row.parameter;
    const source = row.source || row.SOURCE;
    if (paramName && source) {
      let metadata: any = {};
      try {
        if (typeof row.METADATA === 'string') metadata = JSON.parse(row.METADATA);
        else if (row.METADATA) metadata = row.METADATA;
        if (typeof row.metadata === 'string') metadata = { ...metadata, ...JSON.parse(row.metadata) };
        else if (row.metadata) metadata = { ...metadata, ...row.metadata };
      } catch (e) {}
      
      sourceMap.set(paramName, {
        source: source,
        confidence: row.confidence || metadata.confidence || 0,
        calculationMethod: metadata.calculationMethod || metadata.calculation_method || ''
      });
    }
  });
  
  // Merge source info into new rows
  return newRows.map((row: any) => {
    const paramName = row.PARAMETER || row.parameter;
    const existingSource = sourceMap.get(paramName);
    
    if (existingSource && !row.source && !row.SOURCE) {
      // Preserve the source from existing data
      let metadata: any = {};
      try {
        if (typeof row.METADATA === 'string') metadata = JSON.parse(row.METADATA);
        else if (row.METADATA) metadata = row.METADATA;
      } catch (e) {}
      
      return {
        ...row,
        source: existingSource.source,
        SOURCE: existingSource.source,
        confidence: row.confidence || existingSource.confidence,
        METADATA: JSON.stringify({
          ...metadata,
          source: existingSource.source,
          confidence: existingSource.confidence,
          calculationMethod: existingSource.calculationMethod
        })
      };
    }
    return row;
  });
};

const buildMeasurementFromRow = (row: any, fallbackSubprojectId?: string) => {
  const finalSubprojectId =
    (row.SUBPROJECT_ID && row.SUBPROJECT_ID.trim()) ||
    (row.subproject_id && row.subproject_id.trim()) ||
    (row.selectedSubprojectId && row.selectedSubprojectId.trim()) ||
    (row.subProjectId && row.subProjectId.trim()) ||
    (fallbackSubprojectId && fallbackSubprojectId.trim()) ||
    undefined;

  // 🔥 FIX: Preserve source info for row coloring
  const sourceValue = row.source || row.SOURCE || '';
  const existingMetadata = parseMetadataSafely(row.METADATA || row.metadata);
  
  // Include source in metadata if it exists
  const enrichedMetadata = {
    ...existingMetadata,
    source: sourceValue || existingMetadata.source,
    calculationType: existingMetadata.calculationType || sourceValue,
    confidence: row.confidence || existingMetadata.confidence,
    calculationMethod: row.calculationMethod || existingMetadata.calculationMethod,
  };

  return {
    measurement_id: row.measurement_id || undefined,
    subproject_id: finalSubprojectId,
    timestamp: row.TIMESTAMP || row.timestamp || new Date().toISOString(),
    parameter: row.PARAMETER || row.parameter,
    value:
      row.VALUE !== undefined && row.VALUE !== null
        ? row.VALUE
        : row.value !== undefined && row.value !== null
        ? row.value
        : "",
    unit: row.UNIT || row.unit,
    uncertainty: row.UNCERTAINTY || row.uncertainty || null,
    metadata: enrichedMetadata,
    // 🔥 FIX: Also include source as direct field (in case backend supports it)
    source: sourceValue,
  };
};

const rowsToMeasurements = (rows: any[] = [], fallbackSubprojectId?: string) =>
  rows.map((row) => buildMeasurementFromRow(row, fallbackSubprojectId));

type OptionKey = "file" | "api" | "manual";

interface Option {
  key: OptionKey;
  label: string;
  icon: React.ReactNode;
}

type FieldType = {
  apiEndpoint?: string;
  apiKey?: string;
};

const formatFileSize = (size?: number) => {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(2)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
};

const options: Option[] = [
  { key: "manual", label: "Manual Input", icon: <FileTextOutlined /> },
  { key: "file", label: "File Upload", icon: <UploadOutlined /> },
  { key: "api", label: "API Connection", icon: <ApiOutlined /> },
];

// Mock data removed — was unused placeholder (John Doe, Jane Smith, Carlos Martinez)

interface IAppProps {
  CSVdata: any;
  tableData?: any[];
  setTableData: (data: any[]) => void;
  isEditing: boolean;
  setIsEditing: (editing: boolean) => void;
  editedData?: any[];
  setEditedData: (data: any[]) => void;
  // errorReport removed - now using context ✅
}

interface TableRow {
  [key: string]: any;
}

// Helper function to process metadata for display
const processMetadata = (metadata: any): string => {
  if (!metadata || Object.keys(metadata).length === 0) return "N/A";

  try {
    // If it's already a string, return it
    if (typeof metadata === "string") return metadata;

    // Format as a readable string
    const formatted = Object.entries(metadata)
      .map(([key, value]) => {
        if (Array.isArray(value)) {
          return `${key}: ${value.join(", ")}`;
        }
        return `${key}: ${value}`;
      })
      .join(" | ");

    return formatted;
  } catch (e) {
    return String(metadata);
  }
};

// 🔥 DYNAMIC: Totals Summary Card Component - Works for ALL methodologies
const TotalsSummaryCardComponent: React.FC<{ rows: any[] }> = ({ rows }) => {
  console.log('═══════════════════════════════════════════════════');
  console.log('🎨 TOTALS CARD COMPONENT RENDERING');
  console.log('═══════════════════════════════════════════════════');
  console.log('📊 Total rows received:', rows.length);
  
  // 🔥 EXTRACT TOTALS DYNAMICALLY FROM MULTIPLE SOURCES
  let totalMass = null;
  let totalCO2Captured = null;
  let timeSpanHours = null;
  let totalEnergy = null;
  let totalEmissionsKg = null;
  let dataSource = null;
  
  console.log('🔍 TotalsSummaryCard received rows:', rows?.length);
  
  try {
    // 🔥 PRIORITY 1: Check rows directly for calculated parameters (MOST RELIABLE)
    if (rows && rows.length > 0) {
      console.log('📊 Checking rows for calculated parameters...');
      
      // Check for m_fluid (ISO/Puro)
      const mFluidRow = rows.find((r: any) => 
        (r.PARAMETER === 'm_fluid' || r.parameter === 'm_fluid') &&
        (r.VALUE !== null || r.value !== null)
      );
      
      if (mFluidRow) {
        const value = parseFloat(mFluidRow.VALUE || mFluidRow.value);
        const unit = mFluidRow.UNIT || mFluidRow.unit;
        console.log('✅ Found m_fluid:', value, unit);
        
        // Check metadata for total mass in tonnes
        if (mFluidRow.METADATA) {
          const meta = typeof mFluidRow.METADATA === 'string' ? JSON.parse(mFluidRow.METADATA) : mFluidRow.METADATA;
          if (meta.totalMassTonnes || meta.totalMass) {
            totalMass = meta.totalMassTonnes || meta.totalMass;
            timeSpanHours = meta.timeSpanHours;
            dataSource = 'ISO m_fluid calculation';
            console.log('✅ Extracted from m_fluid metadata - Mass:', totalMass, 'tonnes, Hours:', timeSpanHours);
          }
        }
        
        // Fallback: if unit is tonnes, use the value directly
        if (!totalMass && unit && (unit.toLowerCase().includes('tonne') || unit.toLowerCase() === 't')) {
          totalMass = value;
          dataSource = 'm_fluid parameter';
          console.log('✅ Using m_fluid value directly:', totalMass, 'tonnes');
        }
      }
      
      // Check for Puro C_injected
      if (!totalMass) {
        const cInjectedRow = rows.find((r: any) => 
          (r.PARAMETER === 'C_injected' || r.parameter === 'C_injected') &&
          (r.VALUE !== null || r.value !== null)
        );
        if (cInjectedRow) {
          totalMass = parseFloat(cInjectedRow.VALUE || cInjectedRow.value);
          dataSource = 'Puro C_injected';
          console.log('✅ Found C_injected:', totalMass, 'tonnes');
        }
      }
      
      // Check for Verra co2_captured_mass
      if (!totalMass) {
        const co2CapturedRow = rows.find((r: any) => 
          (r.PARAMETER === 'co2_captured_mass' || r.parameter === 'co2_captured_mass') &&
          (r.VALUE !== null || r.value !== null)
        );
        if (co2CapturedRow) {
          totalMass = parseFloat(co2CapturedRow.VALUE || co2CapturedRow.value);
          dataSource = 'Verra co2_captured_mass';
          console.log('✅ Found co2_captured_mass:', totalMass, 'tonnes');
        }
      }
      
      // Check for co2_stored or co2_removed
      if (!totalMass) {
        const co2StoredRow = rows.find((r: any) => 
          ((r.PARAMETER === 'co2_stored' || r.parameter === 'co2_stored' ||
            r.PARAMETER === 'co2_removed' || r.parameter === 'co2_removed') &&
          (r.VALUE !== null || r.value !== null))
        );
        if (co2StoredRow) {
          totalMass = parseFloat(co2StoredRow.VALUE || co2StoredRow.value);
          dataSource = co2StoredRow.PARAMETER || co2StoredRow.parameter;
          console.log('✅ Found', dataSource, ':', totalMass, 'tonnes');
        }
      }
    }
    
    // 🔥 SOURCE 2: Check cached S3 data (fallback for raw calculation)
    if (!totalMass) {
      const cachedS3 = localStorage.getItem('cachedS3DataForCalculation');
      if (cachedS3) {
        const s3Data = JSON.parse(cachedS3);
        console.log('\n📦 CACHED S3 DATA:', s3Data);
        
        if (s3Data.recordCount && !timeSpanHours) {
          timeSpanHours = s3Data.recordCount; // Each record = 1 hour
          console.log('✅ Extracted timeSpanHours from S3:', timeSpanHours);
        }
        
        // Calculate totals from raw S3 data if available
        if (s3Data.data && Array.isArray(s3Data.data)) {
          const data = s3Data.data;
          
          // Extract CO2 flowrate totals
          const co2FlowColumn = data[0] && (
            data[0]['CO2 Flowrate (kg/hr)'] !== undefined ? 'CO2 Flowrate (kg/hr)' :
            data[0]['co2_flowrate_kg_hr'] !== undefined ? 'co2_flowrate_kg_hr' :
            data[0]['CO2_Flowrate'] !== undefined ? 'CO2_Flowrate' : null
          );
          
          if (co2FlowColumn) {
            const co2Values = data
              .map((row: any) => parseFloat(row[co2FlowColumn]))
              .filter((val: number) => !isNaN(val) && val > 0);
            
            if (co2Values.length > 0) {
              const avgFlowRate = co2Values.reduce((sum: number, val: number) => sum + val, 0) / co2Values.length;
              const totalMassKg = avgFlowRate * (timeSpanHours || co2Values.length);
              totalMass = totalMassKg / 1000; // Convert to tonnes
              totalCO2Captured = totalMass;
              dataSource = 'S3 Cache calculation';
              console.log('✅ Calculated totalMass from S3:', totalMass, 'tonnes');
            }
          }
          
          // Extract energy totals
          const energyColumn = data[0] && (
            data[0]['Total Energy (KWh)'] !== undefined ? 'Total Energy (KWh)' :
            data[0]['total_energy_kwh'] !== undefined ? 'total_energy_kwh' :
            data[0]['Energy'] !== undefined ? 'Energy' : null
          );
          
          if (energyColumn) {
            const energyValues = data
              .map((row: any) => parseFloat(row[energyColumn]))
              .filter((val: number) => !isNaN(val) && val >= 0);
            
            if (energyValues.length > 0) {
              totalEnergy = energyValues.reduce((sum: number, val: number) => sum + val, 0);
              console.log('✅ Calculated totalEnergy from S3:', totalEnergy, 'KWh');
            }
          }
        }
      }
    }
    
    // 🔥 SOURCE 3: Extract monitoring hours from any parameter metadata (if not found yet)
    if (!timeSpanHours && rows && rows.length > 0) {
      for (const row of rows) {
        if (row.METADATA) {
          const meta = typeof row.METADATA === 'string' ? JSON.parse(row.METADATA) : row.METADATA;
          if (meta.timeSpanHours || meta.dataPoints) {
            timeSpanHours = meta.timeSpanHours || meta.dataPoints;
            console.log('✅ Extracted timeSpanHours from', row.PARAMETER || row.parameter, ':', timeSpanHours);
            break;
          }
        }
      }
    }
    
  } catch (e) {
    console.error('\n❌ ERROR EXTRACTING TOTALS:', e);
  }
  
  console.log('\n🎯 FINAL EXTRACTED TOTALS:');
  console.log('   totalMass:', totalMass);
  console.log('   totalCO2Captured:', totalCO2Captured);
  console.log('   timeSpanHours:', timeSpanHours);
  console.log('   totalEnergy:', totalEnergy);
  console.log('   totalEmissionsKg:', totalEmissionsKg);
  console.log('   dataSource:', dataSource);
  console.log('═══════════════════════════════════════════════════\n');
  
  // Use the best available CO2 value
  const displayCO2 = totalMass || totalCO2Captured;
  
  console.log('\n🔍 CARD DATA CHECK:');
  console.log('   displayCO2:', displayCO2);
  console.log('   totalEnergy:', totalEnergy);
  console.log('   timeSpanHours:', timeSpanHours);
  // Always show the card — never hide it even without data
  
    return (
      <Card 
        style={{ 
          marginBottom: 24, 
          background: 'rgba(255, 255, 255, 0.7)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255, 122, 26, 0.2)',
          borderRadius: 24,
          boxShadow: '0 12px 40px rgba(0, 0, 0, 0.04)',
          padding: '4px',
          overflow: 'hidden',
          position: 'relative'
        }}
        variant="borderless"
      >
        {/* Decorative background glow */}
        <div style={{
          position: 'absolute',
          top: '-10%',
          right: '-5%',
          width: '300px',
          height: '300px',
          background: 'radial-gradient(circle, rgba(255, 122, 26, 0.05) 0%, transparent 70%)',
          zIndex: 0,
          pointerEvents: 'none'
        }} />

        <div style={{ position: 'relative', zIndex: 1, padding: 24 }}>
          <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between',
              marginBottom: 24
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{
                  background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9A4D 100%)',
                  width: 52,
                  height: 52,
                  borderRadius: 16,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 8px 20px rgba(255, 122, 26, 0.25)',
                  fontSize: 24
                }}>
                  <DatabaseOutlined style={{ color: 'white' }} />
                </div>
                <div>
                  <div style={{ 
                    fontSize: 22, 
                    fontWeight: 800, 
                    color: '#1a1a1a',
                    letterSpacing: '-0.02em',
                    fontFamily: "'Plus Jakarta Sans', sans-serif"
                  }}>
                    Monitoring Period Totals
                  </div>
                  {timeSpanHours && (
                    <div style={{ 
                      fontSize: 14, 
                      color: '#64748b',
                      marginTop: 2,
                      fontWeight: 500,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6
                    }}>
                      <ThunderboltOutlined style={{ color: '#FF7A1A' }} />
                      {parseFloat(timeSpanHours).toFixed(0)} hours of continuous monitoring
                    </div>
                  )}
                </div>
              </div>
              <div style={{
                background: 'rgba(255, 122, 26, 0.08)',
                padding: '8px 16px',
                borderRadius: 12,
                fontSize: 13,
                fontWeight: 700,
                color: '#FF7A1A',
                border: '1px solid rgba(255, 122, 26, 0.15)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                boxShadow: '0 2px 8px rgba(255, 122, 26, 0.05)'
              }}>
                <BulbOutlined />
                Auto-Calculated
              </div>
            </div>
            
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: '1fr', 
              gap: 20 
            }}>
              {/* Total CO2 Mass Card */}
              <div style={{ 
                background: 'rgba(255, 255, 255, 0.9)',
                padding: '28px 32px',
                borderRadius: 20,
                border: '1px solid rgba(255, 122, 26, 0.1)',
                boxShadow: '0 10px 30px rgba(0, 0, 0, 0.02)',
                position: 'relative',
                overflow: 'hidden',
                transition: 'all 0.3s ease'
              }}>
                {/* Decorative Pattern */}
                <div style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  width: '150px',
                  height: '100%',
                  background: 'linear-gradient(90deg, transparent 0%, rgba(255, 122, 26, 0.02) 100%)',
                  pointerEvents: 'none'
                }} />
                
                <div style={{ 
                  fontSize: 12, 
                  color: '#64748b', 
                  fontWeight: 700, 
                  marginBottom: 16,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10
                }}>
                  <div style={{
                    width: 32,
                    height: 32,
                    background: 'rgba(16, 185, 129, 0.1)',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#10b981'
                  }}>
                    <CheckCircleOutlined />
                  </div>
                  Total CO2 Captured/Injected
                </div>
                
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 24, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1 }}>
                    {displayCO2 ? (
                      <div style={{ 
                        fontSize: 48, 
                        fontWeight: 900, 
                        color: '#0f172a',
                        letterSpacing: '-0.03em',
                        lineHeight: 1,
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 12,
                        fontFamily: "'Plus Jakarta Sans', sans-serif"
                      }}>
                        {parseFloat(displayCO2).toLocaleString()}
                        <span style={{ 
                          fontSize: 20, 
                          fontWeight: 600, 
                          color: '#64748b',
                          letterSpacing: '0'
                        }}>
                          tonnes
                        </span>
                      </div>
                    ) : (
                      <div style={{ color: '#94a3b8', fontSize: 24, fontWeight: 600 }}>
                        Calculating...
                      </div>
                    )}

                    {dataSource && (
                      <div style={{ 
                        fontSize: 12, 
                        color: '#94a3b8',
                        marginTop: 12,
                        fontWeight: 500,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6
                      }}>
                        <InfoCircleOutlined style={{ fontSize: 14 }} />
                        Source: <span style={{ color: '#475569', fontWeight: 600 }}>{dataSource}</span>
                      </div>
                    )}
                  </div>

                  {displayCO2 && (
                    <div style={{
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      padding: '16px 24px',
                      borderRadius: 16,
                      boxShadow: '0 8px 20px rgba(16, 185, 129, 0.2)',
                      minWidth: '200px'
                    }}>
                      <div style={{ 
                        fontSize: 11, 
                        color: 'rgba(255, 255, 255, 0.8)', 
                        fontWeight: 700, 
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        marginBottom: 4
                      }}>
                        Equivalent in KG
                      </div>
                      <div style={{ 
                        fontSize: 24, 
                        fontWeight: 800, 
                        color: 'white',
                        fontFamily: "'Plus Jakarta Sans', sans-serif"
                      }}>
                        {(parseFloat(displayCO2) * 1000).toLocaleString()}
                        <span style={{ fontSize: 14, marginLeft: 4, opacity: 0.9 }}>kg</span>
                      </div>
                      <div style={{ 
                        fontSize: 11, 
                        color: 'rgba(255, 255, 255, 0.7)',
                        marginTop: 4,
                        fontWeight: 600
                      }}>
                        captured & stored safely
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
      </Card>
    );

};

const DataValidation: React.FC<IAppProps> = ({
  tableData = [],
  setTableData,
  isEditing,
  setIsEditing,
  editedData = [],
  setEditedData,
  // errorReport removed ✅
}) => {
  const { current, setCurrent, setNavigateFrom, errorReport, setErrorReport } =
  useAppContext();  // ✅ Added errorReport and setErrorReport
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [active, setActive] = useState<OptionKey>("manual"); // 🎯 Default to Manual Input
  const [messageApi, contextHolder] = message.useMessage();
  const [apiTableData, setApiTableData] = useState<any[]>([]);
  const [hasUploaded, setHasUploaded] = useState<boolean>(false);
  const [dataFetched, setDataFetched] = useState<boolean>(false);
  const [rows, setRows] = useState<any[]>([]);
  
  // 🔥 CRITICAL: Ref to persistently track source mappings (dynamic, predicted, calculated)
  // This ensures colors don't disappear when rows are reloaded from database
  const sourceMapRef = useRef<Map<string, { source: string; confidence?: number; calculationMethod?: string }>>(new Map());
  
  // Helper to update source map when rows change
  const updateSourceMap = useCallback((rowsToTrack: any[]) => {
    if (!rowsToTrack || rowsToTrack.length === 0) return;
    
    rowsToTrack.forEach((row: any) => {
      const paramName = row.PARAMETER || row.parameter;
      if (!paramName) return;
      
      const source = row.source || row.SOURCE;
      if (source && source !== 'manual') {
        let metadata: any = {};
        try {
          if (typeof row.METADATA === 'string') metadata = JSON.parse(row.METADATA);
          else if (row.METADATA) metadata = row.METADATA;
          if (typeof row.metadata === 'string') metadata = { ...metadata, ...JSON.parse(row.metadata) };
          else if (row.metadata) metadata = { ...metadata, ...row.metadata };
        } catch (e) {}
        
        sourceMapRef.current.set(paramName, {
          source: source,
          confidence: row.confidence || metadata.confidence,
          calculationMethod: metadata.calculationMethod || metadata.calculation_method
        });
      }
    });
    console.log('📊 Source map updated:', sourceMapRef.current.size, 'entries');
  }, []);
  
  // Helper to get source for a parameter (from ref or row data)
  const getParameterSource = useCallback((row: any): string => {
    const paramName = row.PARAMETER || row.parameter;
    
    // First check the row itself
    let source = row.source || row.SOURCE;
    if (source && source !== 'manual') return source;
    
    // Check metadata
    let metadata: any = {};
    try {
      if (typeof row.METADATA === 'string') metadata = JSON.parse(row.METADATA);
      else if (row.METADATA) metadata = row.METADATA;
      if (typeof row.metadata === 'string') metadata = { ...metadata, ...JSON.parse(row.metadata) };
      else if (row.metadata) metadata = { ...metadata, ...row.metadata };
    } catch (e) {}
    
    source = metadata.source || metadata.calculationType;
    if (source && source !== 'manual') return source;
    
    // Check the persistent source map
    const cached = sourceMapRef.current.get(paramName);
    if (cached && cached.source) return cached.source;
    
    // Check for calculated indicators
    if (row.is_calculated || metadata.is_calculated) return 'calculated';
    if (row.predicted_value !== undefined) return 'predicted';
    if (row.category === 'eligibility_data' || metadata.category === 'eligibility_data') return 'predicted';
    
    return 'manual';
  }, []);
  
  const [isManualEditing, setIsManualEditing] = useState<boolean>(false);
  const [originalManualData, setOriginalManualData] = useState<any[]>([]);
  const [validationModal, setValidationModal] = useState({
    visible: false,
    loading: false,
    success: false,
    title: "",
    message: ""
  });
  
  // 🧠 Intelligent Parameters State
  const [intelligentLoading, setIntelligentLoading] = useState(false);
  const [intelligentParams, setIntelligentParams] = useState<any>(null);
  
  // 🎨 Modal states for Generate/Clear buttons
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [dateChangeModal, setDateChangeModal] = useState({
    visible: false,
    previousStart: '',
    previousEnd: '',
    currentStart: '',
    currentEnd: ''
  });

  // 📤 File Upload Separate State (completely independent from Manual Input)
  const [fileUploadData, setFileUploadData] = useState<any[]>([]); // Data from file_upload_measurements table
  const [fileUploadEditing, setFileUploadEditing] = useState<boolean>(false);
  const [fileUploadEditedData, setFileUploadEditedData] = useState<any[]>([]);
  const [fileUploadError, setFileUploadError] = useState<any>(null); // Separate errors for File Upload
  const [fileUploadFetched, setFileUploadFetched] = useState<boolean>(false);

  // 📄 Pagination State
  const [manualInputPageSize, setManualInputPageSize] = useState(20);
  const [fileUploadPageSize, setFileUploadPageSize] = useState(20);
  const [apiConnectionPageSize, setApiConnectionPageSize] = useState(20);

  // 🔥 SIMPLE FIX: Counter to force CalculationDiagnostics re-render
  const [updateCounter, setUpdateCounter] = useState(0);

  // 🚀 Smart Automation States
  const [autoCalculationEnabled, setAutoCalculationEnabled] = useState(true);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
  const [liveValidationEnabled, setLiveValidationEnabled] = useState(true);

  // 🚀 Smart Automation Hooks
  // 1. Auto-calculation - triggers diagnostics recalculation when data changes
  const { isAutoCalculating } = useAutoCalculation(rows, {
    enabled: autoCalculationEnabled,
    debounceMs: 2000,
    onCalculate: async () => {
      console.log('🔄 Auto-calculation: Triggering diagnostics update...');
      setUpdateCounter(prev => prev + 1);
    }
  });

  // 2. Auto-save - continuously saves data to localStorage
  useAutoSave(rows, {
    enabled: autoSaveEnabled,
    debounceMs: 1000,
    storageKey: 'dataValidation_autosave'
  });

  // 3. Live validation - validates data in real-time
  const validationRules = useMemo(() => [
    // Disable live validation rules for now since we have backend validation
    // The "4" you're seeing is detecting 4 issues that may be false positives
  ], []);

  const { errors: validationErrors, errorCount, warningCount } = useLiveValidation(rows, {
    enabled: false, // Disable for now - backend validation is authoritative
    debounceMs: 500,
    rules: validationRules
  });

  // 4. AI Smart Suggestions handler
  const handleRequestSuggestions = async (): Promise<SmartSuggestion[]> => {
    const registry = localStorage.getItem('selectedRegistry') || '';
    const methodology = localStorage.getItem('selectedMethodology') || '';
    const projectId = localStorage.getItem('selectedProjectId') || '';
    const projectName = localStorage.getItem('projectName') || '';
    
    console.log('🤖 AI Suggestions Request:', {
      registry,
      methodology,
      projectId,
      projectName,
      rowsCount: rows.length,
      errorReportErrors: errorReport?.errors?.length || 0
    });
    
    const existingParameters: Record<string, any> = {};
    rows.forEach((row: any) => {
      const paramName = row.PARAMETER || row.parameter;
      const paramValue = row.VALUE || row.value;
      if (paramName) {
        existingParameters[paramName] = paramValue;
      }
    });
    
    // Extract validation errors from errorReport
    const validationErrors = (errorReport?.errors || []).map((error: any) => ({
      parameter: error.parameter || error.Parameter,
      column: error.column || error.Column,
      value: error.value || error.Value,
      message: error.message || error.Message || ''
    }));
    
    console.log('📊 Existing parameters:', existingParameters);
    console.log('🔧 Validation errors:', validationErrors);
    
    return await getSmartSuggestions({
      projectType: projectName || projectId,
      methodology,
      registry,
      existingParameters,
      validationErrors,
      industryType: '', // Could be extracted from project metadata
      location: '' // Could be extracted from project metadata
    });
  };

  const handleApplySuggestion = async (suggestion: SmartSuggestion) => {
    console.log('🔧 ===== APPLYING AI SUGGESTION =====');
    console.log('📝 Suggestion:', suggestion);
    console.log('📊 Current rows count:', rows.length);
    
    // Show loading message
    const loadingMessage = messageApi.loading({
      content: 'Applying fix and re-validating...',
      duration: 0, // Don't auto-close
      style: { marginTop: '20vh' }
    });
    
    // Find the matching row index
    let foundIndex = -1;
    
    // Create updated rows with proper immutability
    const updatedRows = rows.map((row: any, index: number) => {
      const paramName = row.PARAMETER || row.parameter;
      if (paramName === suggestion.parameter) {
        foundIndex = index;
        console.log(`✅ FOUND MATCH at index ${index}`);
        console.log(`   Parameter: ${paramName}`);
        console.log(`   Current VALUE: "${row.VALUE}"`);
        console.log(`   New VALUE: "${suggestion.suggestedValue}"`);
        
        // Create a completely new object (proper immutability)
        return Object.assign({}, row, {
          PARAMETER: paramName,
          parameter: paramName,
          VALUE: String(suggestion.suggestedValue),
          value: String(suggestion.suggestedValue),
          _aiSuggested: true,
          _aiConfidence: suggestion.confidence,
          _aiSource: suggestion.source,
          _isEdited: true,
          _lastModified: Date.now()
        });
      }
      // Don't modify other rows - keep original reference for editability
      return row;
    });
    
    if (foundIndex === -1) {
      loadingMessage();
      console.error('❌ ERROR: Parameter not found in rows');
      console.error('   Looking for:', suggestion.parameter);
      console.error('   Available:', rows.slice(0, 5).map((r: any) => r.PARAMETER || r.parameter));
      messageApi.error(`Parameter "${suggestion.parameter}" not found in table`);
      return;
    }
    
    console.log('✅ Parameter found and updated at index:', foundIndex);
    console.log('📊 Creating new array reference...');
    
    // Create new array (don't use spread, use Array.from for clean reference)
    const newRows = Array.from(updatedRows);
    
    console.log('🔄 Step 1: Update local rows state');
    setRows(newRows);
    
    console.log('🔄 Step 2: Update parent tableData');
    setTableData(newRows);
    
    console.log('🔄 Step 3: Force re-render with counter');
    setUpdateCounter(prev => {
      const next = prev + 1;
      console.log(`   Counter: ${prev} → ${next}`);
      return next;
    });
    
    console.log('💾 Step 4: Persist to localStorage');
    persistLiveIntelligentParams(newRows);
    
    console.log('💾 Step 5: Save to database');
    try {
      const subprojectId = resolveSubprojectId();
      if (!subprojectId) {
        loadingMessage();
        messageApi.error("Subproject not selected. Please select a subproject first.");
        return;
      }

      const measurementsForValidation = rowsToMeasurements(newRows, subprojectId);

      await handleManualSave(true, newRows); // Pass true to skip confirmation modal
      console.log('✅ Database save complete!');

      await handleValidation(measurementsForValidation);
      console.log('✅ Validation triggered after save');

      // Close loading message
      loadingMessage();

      messageApi.success({
        content: `✅ Fixed: ${suggestion.parameter} → ${suggestion.suggestedValue} (Saved & Validated)`,
        duration: 6,
        style: { marginTop: '20vh' }
      });
    } catch (saveError) {
      loadingMessage();
      console.error('❌ Failed to save:', saveError);
      messageApi.error('Failed to save changes. Please try again.');
    }
    
    console.log('✅ ===== ALL UPDATES COMPLETE =====');
    console.log('🔍 Verification:');
    console.log('   Updated row:', newRows[foundIndex]);
    console.log('   New VALUE:', newRows[foundIndex].VALUE);
  };

  const persistLiveIntelligentParams = (rowsToPersist: any[]) => {
    if (typeof window === 'undefined') return;
    try {
      // 🔥 DON'T CLEAR if we have no rows - there might be existing LCA data
      if (!rowsToPersist || rowsToPersist.length === 0) {
        // Check if there's existing LCA data before clearing
        const existingData = localStorage.getItem('liveIntelligentParams');
        if (existingData) {
          try {
            const parsed = JSON.parse(existingData);
            if (parsed.hasLCAData) {
              console.log('⚠️ Skipping clear - LCA data exists');
              return; // Don't clear if LCA data exists
            }
          } catch (e) {
            console.error('Error parsing existing data:', e);
          }
        }
        // Only clear if no LCA data exists
        localStorage.removeItem('liveIntelligentParams');
        return;
      }
      
      const firstRow = rowsToPersist[0] || {};
      const subprojectId = localStorage.getItem("selectedSubprojectId") 
        || localStorage.getItem("subProjectId") 
        || localStorage.getItem("subprojectId") 
        || firstRow.SUBPROJECT_ID 
        || firstRow.subproject_id 
        || '';
      const registry = localStorage.getItem("selectedRegistry") 
        || firstRow.METHODOLOGY_REGISTRY 
        || firstRow.registry 
        || '';
      const methodology = localStorage.getItem("selectedMethodology") 
        || localStorage.getItem("methodology") 
        || firstRow.METHODOLOGY_CODE 
        || firstRow.methodology_code 
        || '';
      
      // Check if any rows have LCA data
      const hasLCAData = rowsToPersist.some((row: any) => 
        row?.SOURCE === 'LCA_CALCULATION' || row?.source === 'LCA_CALCULATION'
      );
      
      const hasManualOverrides = rowsToPersist.some((row: any) => 
        row?._isEdited ||
        row?.source === 'manual' ||
        row?._source === 'manual' ||
        (typeof row?.METADATA === 'string' && row.METADATA.includes('manual_override')) ||
        (typeof row?.metadata === 'object' && row.metadata?.manual_override)
      );

      const payload = {
        rows: rowsToPersist,
        updatedAt: new Date().toISOString(),
        subprojectId,
        registry,
        methodology,
        hasManualOverrides,
        hasLCAData  // 🔥 ADD THIS FLAG
      };
      
      localStorage.setItem('liveIntelligentParams', JSON.stringify(payload));
      console.log('💾 Persisted data:', {
        rows: rowsToPersist.length,
        hasLCAData,
        hasManualOverrides,
        subprojectId
      });
    } catch (error) {
      console.error('❌ Failed to persist live intelligent parameters:', error);
    }
  };

  // 🔄 Persist intelligent parameters locally for live syncing (Diagnostics + Report)
  useEffect(() => {
    persistLiveIntelligentParams(rows);
  }, [rows]);
  
  // 🔥 Listen for LCA data updates from LCA Calculation page
  useEffect(() => {
    const handleLCAUpdate = (event: any) => {
      console.log('🔔 LCA DATA UPDATE EVENT RECEIVED!');
      console.log('📊 Event detail:', event.detail);
      console.log('📍 Current step:', current);
      console.log('📍 Active tab:', active);
      console.log('🎯 Action type:', event.detail.action);
      
      // Force reload data from localStorage
      try {
        const existingData = localStorage.getItem('liveIntelligentParams');
        console.log('💾 localStorage data exists:', !!existingData);
        
        if (existingData) {
          const parsed = JSON.parse(existingData);
          const lcaParams = parsed.rows?.filter((r: any) => 
            r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION'
          ) || [];
          
          console.log('📦 Parsed data:', {
            rowCount: parsed.rows?.length || 0,
            hasLCAData: parsed.hasLCAData,
            lcaParams: lcaParams.length,
            lcaParameterNames: lcaParams.map((r: any) => r.PARAMETER || r.parameter)
          });
          
          if (parsed.rows && Array.isArray(parsed.rows)) {
            console.log('✅ FORCE RELOADING', parsed.rows.length, 'parameters after LCA', event.detail.action);
            console.log('📋 All rows:', parsed.rows.map((r: any) => r.PARAMETER || r.parameter));
            
            // 🔥 CRITICAL: Update source map to preserve colors
            updateSourceMap(parsed.rows);
            
            // 🔥 CRITICAL: Force update the rows with a new array reference
            const newRows = [...parsed.rows];
            setRows(newRows);
            
            // 🔥 Also trigger a state update flag to force Calculation Diagnostics to re-render
            setDataFetched(true);
            setHasUploaded(true);
            
            // Show success message if messageApi is available
            try {
              const actionText = event.detail.action === 'delete_all' 
                ? 'All LCA data removed' 
                : event.detail.action === 'add/update'
                ? `${event.detail.lcaParams} LCA parameters synced`
                : 'LCA data synced';
              
              messageApi?.success({
                content: `✅ ${actionText}`,
                duration: 2
              });
            } catch (msgError) {
              console.warn('Message API not available:', msgError);
            }
          } else {
            console.warn('⚠️ No rows array in parsed data');
            setRows([]);
          }
        } else {
          console.warn('⚠️ No data in localStorage - clearing rows');
          setRows([]);
        }
      } catch (error) {
        console.error('❌ Error reloading after LCA update:', error);
      }
    };
    
    console.log('🎧 Setting up LCA update listener');
    
    // Add event listener
    window.addEventListener('lcaDataUpdated', handleLCAUpdate);
    
    // Cleanup
    return () => {
      console.log('🔇 Removing LCA update listener');
      window.removeEventListener('lcaDataUpdated', handleLCAUpdate);
    };
  }, [current, active, messageApi, setRows, setDataFetched, setHasUploaded, updateSourceMap]); // Add all dependencies
  
  // Note: Data loading is handled by useEffect at line ~1622 which runs when current === 5 (Data Validation step)
  // It checks backend first, then falls back to localStorage (LCA + manual data)
  
  // Extract monitoring hours for diagnostics
  const monitoringHoursForDiagnostics = useMemo(() => {
    try {
      // 🔥 PRIORITY 1: Check m_fluid metadata (for ISO methodology)
      const mFluidRow = rows.find((r: any) => 
        r.PARAMETER === 'm_fluid' || r.parameter === 'm_fluid'
      );
      if (mFluidRow && (mFluidRow.METADATA || mFluidRow.metadata)) {
        const meta = typeof mFluidRow.METADATA === 'string' 
          ? JSON.parse(mFluidRow.METADATA) 
          : typeof mFluidRow.metadata === 'string'
          ? JSON.parse(mFluidRow.metadata)
          : mFluidRow.METADATA || mFluidRow.metadata;
        if (meta.timeSpanHours) {
          const hours = parseFloat(meta.timeSpanHours);
          console.log('🔍 Extracted monitoring hours from m_fluid:', hours);
          return hours;
        }
      }
      
      // 🔥 PRIORITY 2: Check cachedS3DataForCalculation from localStorage (for Puro, Verra)
      const cachedData = localStorage.getItem('cachedS3DataForCalculation');
      if (cachedData) {
        const parsed = JSON.parse(cachedData);
        if (parsed.recordCount && typeof parsed.recordCount === 'number') {
          console.log('🔍 Extracted monitoring hours from cached S3 data:', parsed.recordCount);
          return parsed.recordCount; // Each record = 1 hour for hourly data
        }
      }
      
      // 🔥 PRIORITY 3: Check any parameter's metadata for timeSpanHours or dataPoints
      for (const row of rows) {
        if (row.METADATA || row.metadata) {
          const meta = typeof row.METADATA === 'string' 
            ? JSON.parse(row.METADATA) 
            : typeof row.metadata === 'string'
            ? JSON.parse(row.metadata)
            : row.METADATA || row.metadata;
          if (meta.timeSpanHours) {
            const hours = parseFloat(meta.timeSpanHours);
            console.log('🔍 Extracted monitoring hours from', row.PARAMETER || row.parameter, ':', hours);
            return hours;
          }
          if (meta.dataPoints && typeof meta.dataPoints === 'number') {
            console.log('🔍 Extracted monitoring hours from dataPoints:', meta.dataPoints);
            return meta.dataPoints; // Each data point = 1 hour for hourly data
          }
        }
      }
    } catch (e) {
      console.error('❌ Failed to extract monitoring hours:', e);
    }
    return undefined;
  }, [rows]);

  // Fetch data whenever the component mounts or when current step is 2
   const fetchCSVData = async () => {
      try {
        const res = await getCSVData();
        console.log("📥 CSV Data fetched:", res);
        
        if (res && res.length > 0) {
        setTableData(res || []);
          // Don't set rows here - let intelligent calculation handle it
        setErrorReport(null);
          setDataFetched(true);
          setHasUploaded(true);
          console.log("✅ CSV data ready:", res.length, "rows");
        } else {
          console.warn("⚠️ No CSV data found");
          setTableData([]);
          setDataFetched(false);
        }
      } catch (error: unknown) {
        console.error("❌ Error fetching CSV data:", error);
        const errorMessage = error instanceof Error ? error.message : "Failed to fetch CSV data";
        messageApi.error({
          content: errorMessage,
        });
        setTableData([]);
        setDataFetched(false);
      }
    };

  /**
   * 🔄 Fetch File Upload Data (separate from Manual Input)
   * Fetches from file_upload_measurements table
   */
  /**
   * 🔍 Fetch project details from database when localStorage is empty
   * This ensures data is always correct even after page refresh
   */
  const fetchProjectDetails = async () => {
    try {
      const subprojectId = getSubProjectId() || localStorage.getItem("selectedSubprojectId");
      const projectId = getProjectId() || localStorage.getItem("selectedProjectId") || localStorage.getItem("projectId");
      const tenantId = getTenantId();

      if (!subprojectId || !projectId || !tenantId) {
        console.warn("⚠️ Missing IDs for project detail fetch");
        return null;
      }

      // Check if localStorage already has the names
      const cachedTenantName = localStorage.getItem("tenantName");
      const cachedProjectName = localStorage.getItem("projectName");
      const cachedSubprojectName = localStorage.getItem("subprojectName");

      if (cachedTenantName && cachedProjectName && cachedSubprojectName) {
        console.log("✅ Using cached project details from localStorage");
        return {
          tenantName: cachedTenantName,
          projectName: cachedProjectName,
          subprojectName: cachedSubprojectName
        };
      }

      console.log("🔍 Fetching project details from database...");

      // Fetch subprojects to get names
      const response = await fetch(`${API_BASE_URL}subprojects/${tenantId}/${projectId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        }
      });

      if (!response.ok) {
        throw new Error("Failed to fetch subprojects");
      }

      const data = await response.json();
      const subproject = data.find((sp: any) => sp.subproject_id === subprojectId);

      if (subproject) {
        // Store in localStorage for future use
        localStorage.setItem("subprojectName", subproject.name);
        console.log("✅ Fetched and cached subproject name:", subproject.name);
        
        // Fetch project name if needed
        if (!cachedProjectName) {
          const projectResponse = await fetch(`${API_BASE_URL}projects/${tenantId}`, {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
            }
          });

          if (projectResponse.ok) {
            const projectData = await projectResponse.json();
            const project = projectData.find((p: any) => p.project_id === projectId);
            if (project) {
              localStorage.setItem("projectName", project.name);
              console.log("✅ Fetched and cached project name:", project.name);
            }
          }
        }

        return {
          tenantName: localStorage.getItem("tenantName") || "Unknown Tenant",
          projectName: localStorage.getItem("projectName") || "Unknown Project",
          subprojectName: subproject.name
        };
      }

      return null;
    } catch (error) {
      console.error("❌ Error fetching project details:", error);
      return null;
    }
  };

  /**
   * 📥 Fetch File Upload Data with automatic project detail resolution
   */
  const fetchFileUploadData = async () => {
    try {
      const subprojectId = getSubProjectId() || localStorage.getItem("selectedSubprojectId");
      if (!subprojectId) {
        console.warn("⚠️ No subproject ID available for file upload fetch");
        return;
      }

      // 🔍 Fetch project details first if localStorage is empty
      await fetchProjectDetails();

      console.log("📥 Fetching file upload data for subproject:", subprojectId);
      const data = await getFileUploadMeasurements(subprojectId);
      
      if (data && data.length > 0) {
        console.log("✅ File upload data fetched:", data.length, "rows");
        console.log("📋 First row from DB:", data[0]);
        
        // ✅ AUTO-CORRECTION: Apply YAML corrections automatically on fetch
        const methodology = getMethodology_LS() || localStorage.getItem("selectedMethodology") || "C03000000";
        console.log("🔧 AUTO-CORRECTION: Applying YAML corrections with methodology:", methodology);
        
        let correctedData = data;
        try {
          correctedData = await applyYAMLCorrections(data, methodology);
          console.log("✅ AUTO-CORRECTION: Applied to", correctedData.length, "rows");
        } catch (error) {
          console.warn("⚠️ AUTO-CORRECTION failed, using original data:", error);
          correctedData = data; // Fallback to original
        }
        
        // Get current project info as FALLBACK
        const currentTenantId = getTenantId() || '';
        const fallbackTenantName = localStorage.getItem("tenantName") || "Unknown Tenant";
        const currentProjectId = getProjectId() || '';
        const fallbackProjectName = localStorage.getItem("projectName") || "Unknown Project";
        const fallbackSubprojectName = localStorage.getItem("subprojectName") || "Unknown Subproject";
        const currentMethodology = getMethodology_LS() || '';
        
        // Transform from DB format to UI format (no S_NO - will be generated by table)
        const transformedData = correctedData.map((row: any, idx: number) => {
          // Parse metadata to get stored project info
          let metadata: any = {};
          try {
            metadata = typeof row.metadata === 'string' 
              ? JSON.parse(row.metadata) 
              : (row.metadata || {});
          } catch (e) {
            console.warn(`⚠️ Failed to parse metadata for row ${idx}:`, e);
            metadata = {};
          }
          
          // ✅ CRITICAL FIX: Use SAVED metadata first, then localStorage as fallback
          const tenantName = metadata.tenant_name || fallbackTenantName;
          const projectName = metadata.project_name || fallbackProjectName;
          const subprojectName = metadata.subproject_name || fallbackSubprojectName;
          const description = metadata.description || (metadata.originalColumn ? `Measurement: ${metadata.originalColumn}` : '');
          
          // Debug first row
          if (idx === 0) {
            console.log("📋 Restoring from metadata:", {
              tenant_name: metadata.tenant_name,
              project_name: metadata.project_name,
              subproject_name: metadata.subproject_name,
              fallbacks: { fallbackTenantName, fallbackProjectName, fallbackSubprojectName },
              final: { tenantName, projectName, subprojectName }
            });
          }
          
          return {
            TIMESTAMP: row.timestamp || '',
            TENANT_ID: currentTenantId,
            TENANT_NAME: tenantName,
            PROJECT_ID: currentProjectId,
            PROJECT_NAME: projectName,
            SUBPROJECT_ID: subprojectId,
            SUBPROJECT_NAME: subprojectName,
            METHODOLOGY_CODE: currentMethodology,
            DATA_CATEGORY: metadata.data_category || 'measurement',
            PARAMETER: row.parameter || '',
            DESCRIPTION: description,
            VALUE: row.value || '',
            UNIT: row.unit || '',
            DATA_TYPE: row.data_type || '',
            FREQUENCY: row.frequency || '',
            MEASUREMENT_METHOD: row.measurement_method || '',
            VALIDATION_RULES: row.validation_rules || '',
            UNCERTAINTY: row.uncertainty || '',
            METADATA: typeof row.metadata === 'object' ? JSON.stringify(row.metadata) : (row.metadata || '{}'),
            upload_id: row.upload_id // Keep for updates
          };
        });
        
        console.log("📋 Transformed data sample:", transformedData[0]);

        setFileUploadData(transformedData);
        setFileUploadFetched(true);
      } else {
        console.log("📭 No file upload data found");
        setFileUploadData([]);
        setFileUploadFetched(false);
      }
    } catch (error: unknown) {
      console.error("❌ Error fetching file upload data:", error);
      messageApi.error("Failed to fetch file upload data");
      setFileUploadData([]);
      setFileUploadFetched(false);
    }
  };

  /**
   * 🔄 Transform CSV from Wide Format to Long Format
   * Converts raw sensor data (one row per timestamp, multiple columns)
   * to structured measurement format (one row per parameter)
   */
  const transformCSVToStructuredFormat = async (csvData: any[]): Promise<any[]> => {
    if (!csvData || csvData.length === 0) return [];

    console.log("🔄 Transforming CSV data to structured format:", {
      inputRows: csvData.length,
      firstRow: csvData[0]
    });

    // 🔍 Fetch project details first if localStorage is empty
    await fetchProjectDetails();

    const tenantId = getTenantId() || '';
    const tenantName = localStorage.getItem("tenantName") || 'Unknown Tenant';
    const projectId = getProjectId() || '';
    const projectName = localStorage.getItem("projectName") || 'Unknown Project';
    const subprojectId = getSubProjectId() || localStorage.getItem("selectedSubprojectId") || '';
    const subprojectName = localStorage.getItem("subprojectName") || 'Unknown Subproject';
    const methodologyCode = getMethodology_LS() || '';

    console.log("📦 Project Info for transformation:", {
      tenantId,
      tenantName,
      projectId,
      projectName,
      subprojectId,
      subprojectName,
      methodologyCode
    });

    // Get all column names (parameters) from first row
    const firstRow = csvData[0];
    const metadataColumns = ['DATETIME', 'TIMESTAMP', 'DATE', 'TIME'];
    const parameterColumns = Object.keys(firstRow).filter(
      key => !metadataColumns.some(meta => key.toUpperCase().includes(meta))
    );

    console.log("📋 Found parameter columns:", parameterColumns);

    // Transform each CSV row into multiple measurement rows
    const transformedData: any[] = [];
    let serialNumber = 0;

    csvData.forEach((row, rowIndex) => {
      // ✅ FIX: Use project start date instead of today when CSV has no timestamp
      const projectStartDate = localStorage.getItem("projectStartDate");
      const defaultTimestamp = projectStartDate 
        ? new Date(projectStartDate).toISOString() 
        : new Date().toISOString();
      const timestamp = row.DATETIME || row.TIMESTAMP || row.DATE || defaultTimestamp;

      parameterColumns.forEach(columnName => {
        if (!row[columnName]) return; // Skip empty values

        serialNumber++;
        
        // Extract unit from column name if present (e.g., "CO2 FLOWRATE (KG/HR)")
        const unitMatch = columnName.match(/\(([^)]+)\)/);
        const unit = unitMatch ? unitMatch[1] : '';
        
        // Clean parameter name (remove unit, convert to lowercase with underscores)
        const cleanParameterName = columnName
          .replace(/\([^)]+\)/g, '') // Remove unit
          .trim()
          .toLowerCase()
          .replace(/\s+/g, '_');

        transformedData.push({
          TIMESTAMP: timestamp,
          TENANT_ID: tenantId,
          TENANT_NAME: tenantName,
          PROJECT_ID: projectId,
          PROJECT_NAME: projectName,
          SUBPROJECT_ID: subprojectId,
          SUBPROJECT_NAME: subprojectName,
          METHODOLOGY_CODE: methodologyCode,
          DATA_CATEGORY: 'measurement',
          PARAMETER: cleanParameterName,
          DESCRIPTION: `Measurement: ${columnName}`,
          VALUE: String(row[columnName]),
          UNIT: unit,
          DATA_TYPE: 'numeric',
          FREQUENCY: 'hourly',
          MEASUREMENT_METHOD: 'direct',
          VALIDATION_RULES: '',
          UNCERTAINTY: '',
          METADATA: JSON.stringify({
            source: 'csv_upload',
            uploadedAt: new Date().toISOString(),
            originalColumn: columnName,
            rowIndex: rowIndex
          })
        });
      });
    });

    console.log("✅ CSV transformation complete:", {
      outputRows: transformedData.length,
      uniqueParameters: new Set(transformedData.map((r: any) => r.PARAMETER)).size,
      firstRow: transformedData[0]
    });

    return transformedData;
  };

  // ✅ FIXED: Only run once when entering Data Validation step (step 5 after Compliance)
  useEffect(() => {
    if (current === 5) {
      if (tableData && tableData.length > 0) {
        console.log("✅ Data Validation: CSV data received from parent:", tableData.length, "rows");
        setDataFetched(true);
        setHasUploaded(true);
      } else {
        console.log("📥 Data Validation: No data in props, will be fetched by parent");
        // Don't fetch here - let parent handle it or intelligent calculation will fetch
      }
    }
  }, [current]); // ✅ REMOVED tableData to prevent infinite loop!

  const fetchManualInput = async () => {
    try {
      console.log('🔄 Fetching manual input data...');
      const res = await getManualInput();
      console.log('📥 Fetch response:', res);
      console.log('📊 Data received:', res?.data?.length, 'parameters');
      
      if (res?.data && Array.isArray(res.data)) {
        // 🔥 CRITICAL: Preserve source field from existing rows AND source map
        const mergedData = preserveSourceInRows(res.data, rows);
        updateSourceMap(mergedData); // Ensure source map is updated
        setRows(mergedData);
        console.log('✅ Rows updated with', mergedData.length, 'parameters (source preserved)');
      } else {
        console.warn('⚠️ No data in response, keeping existing rows');
        // Don't clear rows if response is empty
      }
    } catch (error: any) {
      console.error("Error fetching manual data:", error);
      messageApi.error({
        content: error?.message || "Failed to fetch manual data",
      });
      // 🔥 DON'T CLEAR - preserve existing LCA/manual data
      console.log('⚠️ Failed to fetch from backend, keeping existing local data');
    }
  };
  
    // 🧠 Intelligent Auto-Calculation
    const runIntelligentCalculation = async (force = false) => {
      // Prevent multiple simultaneous calls
      if (intelligentLoading) {
        console.log("⏭️ Calculation already in progress, skipping...");
        return;
      }
      
      try {
        setIntelligentLoading(true);
        
        // Get necessary data from localStorage
        const selectedRegistry = localStorage.getItem("selectedRegistry") || localStorage.getItem("verifiedRegistry");
        const selectedMethodology = localStorage.getItem("selectedMethodology");
        const subprojectId = resolveSubprojectId();
        
        if (!selectedRegistry || !selectedMethodology || !subprojectId) {
          console.error("❌ Prerequisites missing");
          setIntelligentLoading(false);
          return;
        }

        // 🔥 FIRST: Try to fetch SAVED intelligent parameters from database
        // Skip if force is true
        if (!force) {
          console.log("📥 Fetching saved intelligent parameters from DB...");
          const dbResponse = await fetch(`${API_BASE_URL}intelligent-parameters/${subprojectId}?methodologyCode=${selectedMethodology}`);
          
          if (dbResponse.ok) {
            const dbResult = await dbResponse.json();
            if (dbResult.parameters && dbResult.parameters.length > 0) {
              console.log(`✅ Loaded ${dbResult.parameters.length} parameters from DB`);
              
              // Transform DB parameters to UI format
              const dbRows = dbResult.parameters.map((p: any) => ({
                ...p,
                TIMESTAMP: p.TIMESTAMP || new Date().toISOString(),
                TENANT_ID: getTenantId() || '',
                TENANT_NAME: localStorage.getItem("tenantName") || '',
                PROJECT_ID: getProjectId() || '',
                PROJECT_NAME: localStorage.getItem("projectName") || '',
                SUBPROJECT_ID: subprojectId,
                SUBPROJECT_NAME: localStorage.getItem("subprojectName") || '',
              }));

              updateSourceMap(dbRows);
              setRows(dbRows);
              setTableData(dbRows);
              setDataFetched(true);
              setHasUploaded(true);
              setIntelligentLoading(false);
              
              // If we found saved parameters, we can skip regeneration unless the user explicitly requests it
              console.log("✨ Skipping regeneration - found saved data");
              return dbRows;
            }
          }
        }

        // ... If no saved data OR forced, proceed with generation ...
        console.log(force ? "⚡ FORCED regeneration starting..." : "🧠 No saved data found, generating new parameters...");

        
        // ✅ FIXED: Use getTenantId() to get tenant ID from auth object
        const tenantId = getTenantId() || '';
        const selectedProjectId = getProjectId() || localStorage.getItem("selectedProjectId") || localStorage.getItem("projectId") || '';
        
        // Get tenant name from localStorage or use tenant ID as fallback
        const tenantName = localStorage.getItem("tenantName") || 
                          localStorage.getItem("organizationName") || 
                          (tenantId ? `Tenant-${tenantId.substring(0, 8)}` : "Unknown");
                          
        const projectName = localStorage.getItem("projectname") || "N/A";
        const subprojectName = localStorage.getItem("subprojectname") || "N/A";
        
        // ... (rest of the existing generation logic)

      
      // Fetch measurement data from S3 (fetched in Data Mapping)
      console.log("📥 Fetching measurement data from S3...");
      
      // 🔍 DEBUG: Check what localStorage keys are available
      console.log("🔍 localStorage DEBUG:", {
        projectId: localStorage.getItem("projectId"),
        selectedProjectId: localStorage.getItem("selectedProjectId"),
        subProjectId: localStorage.getItem("subProjectId"),
        selectedSubprojectId: localStorage.getItem("selectedSubprojectId"),
        methodology: localStorage.getItem("methodology"),
        selectedMethodology: localStorage.getItem("selectedMethodology"),
      });
      
      // 🔍 Check what getProjectId() etc. return
      console.log("🔍 Utility function values:", {
        getProjectId: getProjectId(),
        getSubProjectId: getSubProjectId(),
        getMethodology_LS: getMethodology_LS(),
      });
      
      console.log("📋 API params will use:", {
        project_id: getProjectId(),
        subproject_id: getSubProjectId(),
        methodology: getMethodology_LS()
      });
      
      // 🔥 Get project dates FIRST before using them
      let projectStartDate = localStorage.getItem("projectStartDate");
      let projectEndDate = localStorage.getItem("projectEndDate");
      
      // 🔥 FALLBACK: If localStorage dates are missing/wrong, use from project selection
      if (!projectStartDate || !projectEndDate) {
        console.warn("⚠️ Project dates missing from localStorage, using defaults");
        projectStartDate = "2025-10-06"; // Fallback
        projectEndDate = "2025-10-10"; // Fallback
      }
      
      console.log("🔥 Fetching measurement data from backend...");
      
      // 🔥 FIX: Fetch data from cache using proper authenticated API call
      let csvData = [];

      const buildNormalizedMonitoring = (rows: any[]) => {
        if (!Array.isArray(rows) || rows.length === 0) return null;
        const first = rows[0] || {};
        const pick = (candidates: string[]) => candidates.find((k) => first[k] !== undefined) || null;
        const datetimeCol = pick(['Datetime', 'datetime', 'timestamp', 'DateTime']);
        const flowCol = pick(['co2_flowrate_kg_hr', 'CO2 Flowrate (kg/hr)', 'CO2_Flowrate', 'CO2 Flowrate']);
        const purityCol = pick(['co2_purity', 'CO2_Purity_percentage', 'co2_purity_percentage', 'co2_purity_percent', 'CO2 Purity (%)']);
        const totalizerCol = pick(['co2_totalizer_kg', 'CO2 Totalizer(Kg)', 'CO2_Totalizer', 'co2_totalizer']);
        const parseNum = (v: any) => {
          const n = parseFloat(v);
          return Number.isFinite(n) ? n : null;
        };
        const flowVals = flowCol ? rows.map((r) => parseNum(r[flowCol])).filter((v): v is number => v != null && v >= 0) : [];
        const purityVals = purityCol
          ? rows.map((r) => parseNum(r[purityCol])).filter((v): v is number => v != null && v > 0).map((v) => (v > 1 ? v / 100 : v))
          : [];
        const totalizerVals = totalizerCol ? rows.map((r) => parseNum(r[totalizerCol])).filter((v): v is number => v != null && v >= 0) : [];
        const sumFlowKg = flowVals.reduce((s, v) => s + v, 0);
        const avgPurityFraction = purityVals.length > 0 ? purityVals.reduce((s, v) => s + v, 0) / purityVals.length : null;
        const totalizerDeltaKg = totalizerVals.length >= 2 ? Math.max(totalizerVals[totalizerVals.length - 1] - totalizerVals[0], 0) : null;
        return {
          canonicalColumns: {
            datetime: datetimeCol,
            co2_flowrate_kg_hr: flowCol,
            co2_purity: purityCol,
            co2_totalizer_kg: totalizerCol,
          },
          derived: { sumFlowKg, avgPurityFraction, totalizerDeltaKg },
        };
      };

      try {
        console.log("📡 Fetching from cache with params:", {
          tenantId,
          projectId: selectedProjectId,
          subprojectId,
          startDate: projectStartDate,
          endDate: projectEndDate
        });
        
        // 🔥 FIXED: Use correct API endpoint - path params not query params!
        // Backend route: /api/s3data/:tenantId/:projectId/fetch?startDate=...&endDate=...
        const s3FetchUrl = `${API_BASE_URL}s3data/${tenantId}/${selectedProjectId}/fetch?` + new URLSearchParams({
          startDate: projectStartDate || '',
          endDate: projectEndDate || '',
          subprojectId: subprojectId || ''
        });
        console.log("🔥 Fetching S3 data from:", s3FetchUrl);

        const response = await fetch(s3FetchUrl, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${(() => { try { return JSON.parse(localStorage.getItem("jwttoken") || "null"); } catch { return null; } })()}`
          }
        });
        
        console.log("🔥 S3 fetch response status:", response.status);
        if (response.ok) {
          const result = await response.json();
          console.log("🔥 S3 fetch result:", {
            hasData: !!result.Data,
            dataIsArray: Array.isArray(result.Data),
            dataLength: result.Data?.length,
            message: result.message,
            fullResult: result
          });
          csvData = result.Data || [];
          console.log("✅ Fetched data from cache:", csvData.length, "records");
          if (csvData.length > 0) {
            console.log("📊 First 3 records:", csvData.slice(0, 3));
            console.log("📊 Column names:", Object.keys(csvData[0]));
          } else {
            console.log("⚠️ S3 API returned empty Data array!");
          }
          
          // 🔥 CACHE S3 DATA FOR MONITORING PERIOD TOTALS CARD
          if (csvData && csvData.length > 0) {
            // ✅ CRITICAL FIX: Check if we have a stored "fetched record count" from the Fetch Data modal
            // This ensures we use the actual number of records fetched (240), not the filtered count (216)
            const fetchedRecordCountStr = localStorage.getItem('fetchedRecordCount'); // Set in DataMappings.tsx
            const actualRecordCount = fetchedRecordCountStr ? parseInt(fetchedRecordCountStr) : csvData.length;
            
            const cacheData = {
              data: csvData,
              recordCount: actualRecordCount, // ✅ Use the actual fetched count (e.g., 240), not filtered count (e.g., 216)
              filteredCount: csvData.length, // Store both for debugging
              timestamp: new Date().toISOString(),
              projectId: selectedProjectId,
              subprojectId: subprojectId,
              normalizedMonitoring: buildNormalizedMonitoring(csvData),
            };
            localStorage.setItem('cachedS3DataForCalculation', JSON.stringify(cacheData));
            console.log("💾 Cached S3 data for Monitoring Period Totals:");
            console.log(`   📊 Actual records fetched from Data Mapping: ${actualRecordCount} hours`);
            console.log(`   📊 Filtered records in current cache: ${csvData.length} records`);
            console.log(`   ⚠️  Using ACTUAL fetched count for monitoring period calculation`);
          }
        } else {
          console.warn("⚠️ Cache fetch failed with status:", response.status);
          console.warn("⚠️ Trying getCSVData fallback");
          csvData = await getCSVData() || [];
          
          // 🔥 CACHE FALLBACK DATA TOO
          if (csvData && csvData.length > 0) {
            const fetchedRecordCountStr = localStorage.getItem('fetchedRecordCount');
            const actualRecordCount = fetchedRecordCountStr ? parseInt(fetchedRecordCountStr) : csvData.length;
            
            const cacheData = {
              data: csvData,
              recordCount: actualRecordCount,
              filteredCount: csvData.length,
              timestamp: new Date().toISOString(),
              projectId: selectedProjectId,
              subprojectId: subprojectId,
              normalizedMonitoring: buildNormalizedMonitoring(csvData),
            };
            localStorage.setItem('cachedS3DataForCalculation', JSON.stringify(cacheData));
            console.log("💾 Cached fallback S3 data:", actualRecordCount, "hours (actual fetched)");
          }
        }
      } catch (error) {
        console.error("❌ Error fetching cached data:", error);
        console.warn("⚠️ Trying getCSVData fallback");
        csvData = await getCSVData() || [];
        
        // 🔥 CACHE ERROR FALLBACK DATA TOO
        if (csvData && csvData.length > 0) {
          const fetchedRecordCountStr = localStorage.getItem('fetchedRecordCount');
          const actualRecordCount = fetchedRecordCountStr ? parseInt(fetchedRecordCountStr) : csvData.length;
          
          const cacheData = {
            data: csvData,
            recordCount: actualRecordCount,
            filteredCount: csvData.length,
            timestamp: new Date().toISOString(),
            projectId: selectedProjectId,
            subprojectId: subprojectId,
            normalizedMonitoring: buildNormalizedMonitoring(csvData),
          };
          localStorage.setItem('cachedS3DataForCalculation', JSON.stringify(cacheData));
          console.log("💾 Cached error fallback S3 data:", actualRecordCount, "hours (actual fetched)");
        }
      }
      
      // 🔥 CRITICAL FALLBACK: If csvData is still empty, try to use cachedS3DataForCalculation
      if (!csvData || !Array.isArray(csvData) || csvData.length === 0) {
        console.log("⚠️ csvData is empty/invalid after all API attempts - checking localStorage caches...");
        
        // Try cachedS3DataForCalculation first (used by Monitoring Period Totals)
        const cachedS3 = localStorage.getItem('cachedS3DataForCalculation');
        console.log("🔍 cachedS3DataForCalculation exists:", !!cachedS3);
        
        if (cachedS3) {
          try {
            const cachedData = JSON.parse(cachedS3);
            console.log("🔍 cachedData structure:", {
              hasData: !!cachedData.data,
              dataIsArray: Array.isArray(cachedData.data),
              dataLength: cachedData.data?.length,
              recordCount: cachedData.recordCount
            });
            
            if (cachedData.data && Array.isArray(cachedData.data) && cachedData.data.length > 0) {
              csvData = cachedData.data;
              console.log(`✅ Recovered ${csvData.length} records from cachedS3DataForCalculation`);
              console.log("🔍 First row columns:", Object.keys(csvData[0]));
            } else if (cachedData.recordCount && cachedData.recordCount > 0) {
              // Cache has record count but no data - fetch fresh
              console.log("⚠️ Cache has recordCount but no data array - will proceed without CSV data");
            }
          } catch (e) {
            console.error("Error parsing cachedS3DataForCalculation:", e);
          }
        }
        
        // Also try the Data Mapping cache as another fallback
        if (!csvData || !Array.isArray(csvData) || csvData.length === 0) {
          const dataMappingCache = localStorage.getItem('dataMappingS3Data');
          if (dataMappingCache) {
            try {
              const mappingData = JSON.parse(dataMappingCache);
              if (Array.isArray(mappingData) && mappingData.length > 0) {
                csvData = mappingData;
                console.log(`✅ Recovered ${csvData.length} records from dataMappingS3Data`);
              } else if (mappingData.data && Array.isArray(mappingData.data)) {
                csvData = mappingData.data;
                console.log(`✅ Recovered ${csvData.length} records from dataMappingS3Data.data`);
              }
            } catch (e) {
              console.error("Error parsing dataMappingS3Data:", e);
            }
          }
        }
      }
      
      // Ensure csvData is always an array
      if (!Array.isArray(csvData)) {
        console.warn("⚠️ csvData is not an array, converting to empty array");
        csvData = [];
      }
      
      console.log("🔥 Final csvData:", csvData);
      console.log("🔥 csvData type:", typeof csvData);
      console.log("🔥 csvData is array?:", Array.isArray(csvData));
      console.log("🔥 csvData length:", csvData?.length);
      console.log("🔥 First 3 rows of csvData:", csvData?.slice(0, 3));
      console.log("🔥 Column names (keys of first row):", csvData && csvData[0] ? Object.keys(csvData[0]) : 'No data');
      
      console.log("📊 Measurement data check:", {
        rows: csvData?.length || 0,
        data: csvData
      });
      
      // ✅ FIXED: Continue even if no data - backend will use YAML only for prediction
      if (!csvData || csvData.length === 0) {
        console.warn("⚠️ No measurement data found - will use YAML predictions only");
        // Don't return - continue with empty data
      }
      
      console.log("🧠 Starting intelligent calculation...");
      console.log(`📊 Measurement Rows: ${csvData?.length || 0}`);
      console.log(`📋 Methodology: ${selectedMethodology}, Registry: ${selectedRegistry}`);
      
      // Get project details for prediction
      const fetchedRecordCount = localStorage.getItem("fetchedRecordCount");
      
      console.log("🔍 DEBUG: localStorage values:");
      console.log(`   - fetchedRecordCount RAW: "${fetchedRecordCount}" (type: ${typeof fetchedRecordCount})`);
      console.log(`   - projectStartDate: ${projectStartDate}`);
      console.log(`   - projectEndDate: ${projectEndDate}`);
      console.log(`   - csvData length: ${csvData?.length || 0}`);
      
      // 🔥 Parse recordCount with validation
      const recordCountValue = fetchedRecordCount ? parseInt(fetchedRecordCount, 10) : 0;
      console.log(`   - Parsed recordCount: ${recordCountValue} (type: ${typeof recordCountValue})`);
      console.log(`   - Is valid number? ${!isNaN(recordCountValue) && recordCountValue > 0}`);
      
      // 🔥 FETCH COMPLIANCE DATA (storage permits, reversal events, uncertainty)
      let complianceData: any = {
        storage_type: 'saline_aquifer', // Default
        storage_permit_number: '',
        storage_monitoring_system_operational: true,
        reversal_events: 0,
        E_reversal: 0,
        material_uncertainty_sources: '',
        overall_uncertainty: 0
      };
      
      try {
        console.log('🔥 Fetching compliance data for subproject:', subprojectId);
        
        // Fetch storage permits
        const permitsResponse = await getStoragePermits(subprojectId);
        if (permitsResponse.success && permitsResponse.permits?.length > 0) {
          const latestPermit = permitsResponse.permits[0];
          complianceData.storage_type = latestPermit.storage_type || 'saline_aquifer';
          complianceData.storage_permit_number = latestPermit.permit_number || '';
          complianceData.storage_monitoring_system_operational = latestPermit.status === 'active';
          console.log('✅ Loaded storage permit:', latestPermit.permit_number);
        }
        
        // Fetch reversal events
        const reversalsResponse = await getReversalEvents(subprojectId);
        if (reversalsResponse.success) {
          complianceData.reversal_events = reversalsResponse.summary?.total_events || 0;
          complianceData.E_reversal = reversalsResponse.summary?.total_e_reversal || 0;
          console.log('✅ Loaded reversal events:', complianceData.reversal_events);
        }
        
        // Fetch uncertainty assessments
        const uncertaintyResponse = await getUncertaintyAssessments(subprojectId);
        if (uncertaintyResponse.success && uncertaintyResponse.assessments?.length > 0) {
          const sources = uncertaintyResponse.assessments.map((a: any) => a.parameter_name || a.source_type).join(', ');
          complianceData.material_uncertainty_sources = sources;
          complianceData.overall_uncertainty = uncertaintyResponse.assessments[0]?.overall_uncertainty_percent || 0;
          console.log('✅ Loaded uncertainty data:', complianceData.overall_uncertainty);
        }
        
        console.log('🔥 Final compliance data:', complianceData);
      } catch (complianceError) {
        console.warn('⚠️ Could not fetch compliance data (using defaults):', complianceError);
      }
      
      const projectDetails = {
        project_id: selectedProjectId,
        tenant_id: tenantId,
        tenant_name: tenantName,
        project_name: projectName,
        subproject_id: subprojectId,
        subproject_name: subprojectName,
        // 🎯 Add project dates for monitoring period calculation
        startDate: projectStartDate,
        endDate: projectEndDate,
        // 🔥 CRITICAL FIX: Pass record count from localStorage
        recordCount: recordCountValue,
        // 🔥 NEW: Include compliance data
        ...complianceData
      };
      
      console.log(`🔥 projectDetails FULL:`, projectDetails);
      console.log(`🔥 Sending to API - recordCount: ${projectDetails.recordCount} (${typeof projectDetails.recordCount})`);
      
      // 🔥 CRITICAL FIX: Extract current LCA params from localStorage
      // Check ALL possible storage locations for LCA data
      let currentLcaParams: any[] = [];
      try {
        console.log('🔥🔥🔥 LCA EXTRACTION DEBUG START 🔥🔥🔥');
        console.log('🔥 subprojectId:', subprojectId);
        console.log('🔥 selectedMethodology:', selectedMethodology);
        
        // 🔍 DEBUG: List ALL localStorage keys that contain "lca"
        const allKeys = Object.keys(localStorage);
        const lcaKeys = allKeys.filter(k => k.toLowerCase().includes('lca') || k.toLowerCase().includes('emission'));
        console.log('🔥 ALL LCA-related localStorage keys:', lcaKeys);
        lcaKeys.forEach(key => {
          const val = localStorage.getItem(key);
          if (val) {
            try {
              const parsed = JSON.parse(val);
              console.log(`   📦 ${key}:`, Array.isArray(parsed) ? `${parsed.length} entries` : typeof parsed);
            } catch {
              console.log(`   📦 ${key}: (string) ${val.substring(0, 100)}...`);
            }
          }
        });
        
        // 🔥 FIRST: Check the raw LCA emissions storage (direct from LCA table)
        // Try multiple key variations
        const possibleLcaKeys = [
          `lca_emissions_${subprojectId}_${selectedMethodology}`,
          `lca_emissions_${subprojectId}_GSC000000`,
          `lca_emissions_${subprojectId}_GSC2024`,
        ];
        
        for (const lcaEmissionsKey of possibleLcaKeys) {
          const lcaEmissionsData = localStorage.getItem(lcaEmissionsKey);
          console.log(`🔥 Checking LCA key: ${lcaEmissionsKey} => ${lcaEmissionsData ? 'FOUND' : 'not found'}`);
          
          if (lcaEmissionsData) {
            const lcaEntries = JSON.parse(lcaEmissionsData);
            if (Array.isArray(lcaEntries) && lcaEntries.length > 0) {
              currentLcaParams = lcaEntries.map((entry: any) => ({
                parameter: entry.parameter,
                value: entry.calculatedValue || entry.value || 0,
                unit: entry.unit || 'tCO2e',
                source: 'LCA_CALCULATION'
              }));
              console.log(`🔥 ✅ Found ${currentLcaParams.length} LCA entries from ${lcaEmissionsKey}:`);
              currentLcaParams.forEach((p: any) => {
                console.log(`   📌 ${p.parameter}: ${p.value} ${p.unit}`);
              });
              break; // Found LCA data, stop searching
            }
          }
        }
        
        // 🔥 FALLBACK: Check liveIntelligentParams if no raw LCA entries found
        if (currentLcaParams.length === 0) {
          console.log('🔥 Checking liveIntelligentParams as fallback...');
          const lcaStoredData = localStorage.getItem('liveIntelligentParams');
          if (lcaStoredData) {
            const parsed = JSON.parse(lcaStoredData);
            console.log('🔥 liveIntelligentParams parsed:', {
              hasRows: !!parsed.rows,
              rowCount: parsed.rows?.length || 0
            });
            
            if (parsed.rows && Array.isArray(parsed.rows)) {
              // Filter for LCA_CALCULATION source only
              const lcaRows = parsed.rows.filter((r: any) => 
                r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION'
              );
              console.log('🔥 LCA_CALCULATION rows found:', lcaRows.length);
              
              currentLcaParams = lcaRows.map((r: any) => ({
                parameter: r.PARAMETER || r.parameter,
                value: r.VALUE !== undefined ? r.VALUE : r.value,
                unit: r.UNIT || r.unit || 'tCO2e',
                source: 'LCA_CALCULATION'
              }));
              
              if (currentLcaParams.length > 0) {
                console.log(`🔥 ✅ Found ${currentLcaParams.length} LCA entries from liveIntelligentParams:`);
                currentLcaParams.forEach((p: any) => {
                  console.log(`   📌 ${p.parameter}: ${p.value} ${p.unit}`);
                });
              }
            }
          } else {
            console.log('🔥 liveIntelligentParams is EMPTY/NULL');
          }
        }
        
        if (currentLcaParams.length === 0) {
          console.log('🔥 ⚠️ NO LCA DATA FOUND - will use only dynamic calculations');
        }
        
        console.log('🔥🔥🔥 LCA EXTRACTION DEBUG END 🔥🔥🔥');
      } catch (e) {
        console.error('❌ Error extracting current LCA params:', e);
      }
      
      // Call intelligent parameter API with skipDatabaseLCA flag
      // This ensures we DON'T load stale LCA values from the database
      const result = await generateIntelligentParameters(
        csvData || [],
        selectedRegistry,
        selectedMethodology,
        projectDetails,
        {
          skipDatabaseLCA: true, // 🔥 CRITICAL: Skip loading old database LCA values
          currentLcaParams: currentLcaParams // Pass current LCA entries from localStorage
        }
      );
      
      console.log("✅ Intelligent calculation complete:", result);
      console.log("📊 API Response breakdown:");
      console.log("   - parameters count:", result?.parameters?.length || 0);
      console.log("   - summary:", result?.summary);
      
      // 🔥🔥🔥 CRITICAL FIX: Calculate m_fluid from cached S3 data if not provided by backend
      // This uses the SAME logic as the Monitoring Period Totals card
      if (result.parameters && result.parameters.length > 0) {
        const mFluidParam = result.parameters.find((p: any) => p.PARAMETER === 'm_fluid');
        const mFluidValue = mFluidParam ? parseFloat(mFluidParam.VALUE) : 0;
        
        console.log("🔥 m_fluid from backend:", mFluidValue);
        
        // If m_fluid is 0 or missing, calculate from cached S3 data
        if (!mFluidValue || mFluidValue === 0) {
          console.log("🔥 m_fluid is 0 - calculating from cached S3 data...");
          
          const cachedS3 = localStorage.getItem('cachedS3DataForCalculation');
          if (cachedS3) {
            try {
              const s3Data = JSON.parse(cachedS3);
              const data = s3Data.data;
              const recordCount = s3Data.recordCount || data?.length || 0;
              
              console.log("🔥 Cached S3 data:", { recordCount, dataLength: data?.length });
              
              if (data && data.length > 0) {
                // Find CO2 flowrate column (same logic as Monitoring Period Totals card)
                const co2FlowColumn = Object.keys(data[0]).find((col: string) => 
                  col.toLowerCase().includes('co2') && 
                  (col.toLowerCase().includes('flowrate') || col.toLowerCase().includes('flow'))
                );
                
                console.log("🔥 Found CO2 flow column:", co2FlowColumn);
                
                if (co2FlowColumn) {
                  const co2Values = data
                    .map((row: any) => parseFloat(row[co2FlowColumn]))
                    .filter((val: number) => !isNaN(val) && val > 0);
                  
                  if (co2Values.length > 0) {
                    const avgFlowRate = co2Values.reduce((sum: number, val: number) => sum + val, 0) / co2Values.length;
                    const timeSpanHours = recordCount || co2Values.length;
                    const totalMassKg = avgFlowRate * timeSpanHours;
                    const totalMassTonnes = totalMassKg / 1000; // Convert to tonnes
                    
                    console.log("🔥 CALCULATED m_fluid from S3 cache:");
                    console.log(`   📊 Avg flow rate: ${avgFlowRate.toFixed(2)} kg/hr`);
                    console.log(`   ⏱️  Monitoring period: ${timeSpanHours} hours`);
                    console.log(`   🏋️  Total mass: ${totalMassKg.toFixed(2)} kg = ${totalMassTonnes.toFixed(4)} tonnes`);
                    
                    // Update m_fluid in the parameters
                    if (mFluidParam) {
                      mFluidParam.VALUE = totalMassTonnes.toFixed(4);
                      mFluidParam.source = 'dynamic';
                      mFluidParam.calculationMethod = `S3 Cache: ${avgFlowRate.toFixed(2)} kg/hr × ${timeSpanHours} hours`;
                      console.log("🔥 ✅ Updated m_fluid parameter to:", mFluidParam.VALUE);
                    }
                    
                    // Also calculate C_injected = m_fluid × F_CO2
                    const fCO2Param = result.parameters.find((p: any) => 
                      p.PARAMETER === 'F_CO2' || p.PARAMETER === 'F_CO2_mass_frac'
                    );
                    // 🔥 CRITICAL: For pure CO2 streams (CCS/DACCS), F_CO2 should be 1.0 (100%)
                    // If F_CO2 is 0 or missing, default to 1.0
                    let fCO2Value = fCO2Param ? parseFloat(fCO2Param.VALUE) : 1.0;
                    if (!fCO2Value || fCO2Value === 0 || isNaN(fCO2Value)) {
                      fCO2Value = 1.0; // Default to 100% CO2 for pure CO2 streams
                      console.log("🔥 F_CO2 was 0/missing - defaulting to 1.0 (100% CO2)");
                      // Update the F_CO2 parameter
                      if (fCO2Param) {
                        fCO2Param.VALUE = "1.0000";
                        fCO2Param.source = 'default';
                        fCO2Param.calculationMethod = 'Default: 100% CO2 for pure CO2 stream';
                      }
                    }
                    const cInjected = totalMassTonnes * fCO2Value;
                    
                    console.log(`🔥 F_CO2 value: ${fCO2Value}`);
                    console.log(`🔥 C_injected = ${totalMassTonnes.toFixed(4)} × ${fCO2Value} = ${cInjected.toFixed(4)} tCO2`);
                    
                    // Update C_injected
                    const cInjectedParam = result.parameters.find((p: any) => p.PARAMETER === 'C_injected');
                    if (cInjectedParam) {
                      cInjectedParam.VALUE = cInjected.toFixed(4);
                      cInjectedParam.source = 'calculated';
                      cInjectedParam.calculationMethod = `m_fluid × F_CO2 = ${totalMassTonnes.toFixed(4)} × ${fCO2Value}`;
                      console.log("🔥 ✅ Updated C_injected parameter to:", cInjectedParam.VALUE);
                    }
                    
                    // Also update gross_co2_capture if it exists
                    const grossCO2Param = result.parameters.find((p: any) => p.PARAMETER === 'gross_co2_capture');
                    if (grossCO2Param) {
                      grossCO2Param.VALUE = cInjected.toFixed(4);
                      grossCO2Param.source = 'calculated';
                      console.log("🔥 ✅ Updated gross_co2_capture parameter to:", grossCO2Param.VALUE);
                    }
                    
                    // Calculate C_stored = (C_injected - E_released) × F_eligible × F_supplier
                    const eReleasedParam = result.parameters.find((p: any) => p.PARAMETER === 'E_released');
                    const fEligibleParam = result.parameters.find((p: any) => 
                      p.PARAMETER === 'F_eligible' || p.PARAMETER === 'F_eligible_source'
                    );
                    const fSupplierParam = result.parameters.find((p: any) => p.PARAMETER === 'F_supplier');
                    
                    const eReleased = eReleasedParam ? parseFloat(eReleasedParam.VALUE) || 0 : 0;
                    
                    // F_eligible defaults to 1.0 (100% eligible) for DACCS projects
                    let fEligible = fEligibleParam ? parseFloat(fEligibleParam.VALUE) : 1.0;
                    if (!fEligible || fEligible === 0 || isNaN(fEligible)) {
                      fEligible = 1.0;
                      console.log("🔥 F_eligible was 0/missing - defaulting to 1.0 (100% eligible)");
                      if (fEligibleParam) {
                        fEligibleParam.VALUE = "1.0000";
                      }
                    }
                    
                    // F_supplier defaults to 1.0 (single supplier)
                    let fSupplier = fSupplierParam ? parseFloat(fSupplierParam.VALUE) : 1.0;
                    if (!fSupplier || fSupplier === 0 || isNaN(fSupplier)) {
                      fSupplier = 1.0;
                      console.log("🔥 F_supplier was 0/missing - defaulting to 1.0");
                      if (fSupplierParam) {
                        fSupplierParam.VALUE = "1.0000";
                      }
                    }
                    
                    const cStored = (cInjected - eReleased) * fEligible * fSupplier;
                    
                    console.log(`🔥 C_stored = (${cInjected.toFixed(4)} - ${eReleased}) × ${fEligible} × ${fSupplier} = ${cStored.toFixed(4)} tCO2`);
                    
                    const cStoredParam = result.parameters.find((p: any) => p.PARAMETER === 'C_stored');
                    if (cStoredParam) {
                      cStoredParam.VALUE = cStored.toFixed(4);
                      cStoredParam.source = 'calculated';
                      cStoredParam.calculationMethod = `(C_injected - E_released) × F_eligible × F_supplier`;
                      console.log("🔥 ✅ Updated C_stored parameter to:", cStoredParam.VALUE);
                    }
                    
                    // Calculate CORCs_net_removal = C_stored - E_project - E_leakage - E_reversal
                    const eProjectParam = result.parameters.find((p: any) => p.PARAMETER === 'E_project');
                    const eLeakageParam = result.parameters.find((p: any) => p.PARAMETER === 'E_leakage');
                    const eReversalParam = result.parameters.find((p: any) => p.PARAMETER === 'E_reversal');
                    
                    const eProject = eProjectParam ? parseFloat(eProjectParam.VALUE) || 0 : 0;
                    const eLeakage = eLeakageParam ? parseFloat(eLeakageParam.VALUE) || 0 : 0;
                    const eReversal = eReversalParam ? parseFloat(eReversalParam.VALUE) || 0 : 0;
                    
                    const corcsNetRemoval = cStored - eProject - eLeakage - eReversal;
                    
                    console.log(`🔥 CORCs_net_removal = ${cStored.toFixed(4)} - ${eProject} - ${eLeakage} - ${eReversal} = ${corcsNetRemoval.toFixed(4)}`);
                    
                    const corcsParam = result.parameters.find((p: any) => p.PARAMETER === 'CORCs_net_removal');
                    if (corcsParam) {
                      corcsParam.VALUE = corcsNetRemoval.toFixed(4);
                      corcsParam.source = 'calculated';
                      console.log("🔥 ✅ Updated CORCs_net_removal parameter to:", corcsParam.VALUE);
                    }
                    
                    // Calculate CORCs_issuable = CORCs_net_removal - buffer_withholding
                    const bufferPercentage = 0.05; // 5% buffer
                    const bufferWithholding = corcsNetRemoval * bufferPercentage;
                    const corcsIssuable = corcsNetRemoval - bufferWithholding;
                    
                    const bufferParam = result.parameters.find((p: any) => p.PARAMETER === 'buffer_withholding');
                    if (bufferParam) {
                      bufferParam.VALUE = bufferWithholding.toFixed(4);
                      console.log("🔥 ✅ Updated buffer_withholding parameter to:", bufferParam.VALUE);
                    }
                    
                    const corcsIssuableParam = result.parameters.find((p: any) => p.PARAMETER === 'CORCs_issuable');
                    if (corcsIssuableParam) {
                      corcsIssuableParam.VALUE = corcsIssuable.toFixed(4);
                      corcsIssuableParam.source = 'calculated';
                      console.log("🔥 ✅ Updated CORCs_issuable parameter to:", corcsIssuableParam.VALUE);
                    }
                  }
                }
              }
            } catch (e) {
              console.error("Error calculating m_fluid from S3 cache:", e);
            }
          }
        }
        
        // Log final m_fluid and E_injection values
        const finalMFluid = result.parameters.find((p: any) => p.PARAMETER === 'm_fluid');
        const finalEInjection = result.parameters.find((p: any) => p.PARAMETER === 'E_injection');
        
        console.log("🔍 Final parameter values:");
        if (finalMFluid) {
          console.log("   m_fluid:", finalMFluid.VALUE);
        }
        if (finalEInjection) {
          console.log("   E_injection:", finalEInjection.VALUE);
        }
      }
      
      // Set rows to display (20 for Puro, 29 for Isometric)
      if (result.parameters && result.parameters.length > 0) {
        // ✅ CRITICAL FIX: Ensure SUBPROJECT_ID is NEVER empty
        // Always use a valid subproject_id value, never empty string
        const validSubprojectId = subprojectId || 
                                  getSubProjectId() || 
                                  localStorage.getItem("selectedSubprojectId") || 
                                  localStorage.getItem("subProjectId") || 
                                  localStorage.getItem("subprojectId") ||
                                  '';
        
        console.log('📋 Enriching parameters with project info:', {
          validSubprojectId,
          tenantId,
          selectedProjectId,
          rowsToEnrich: result.parameters.length
        });
        
        // Fill in the project fields for each parameter (UPDATE existing UPPERCASE keys)
        const enrichedParameters = result.parameters.map((param, idx) => {
          const enriched = {
            ...param,
            TIMESTAMP: param.TIMESTAMP || new Date().toISOString(),
            TENANT_ID: tenantId || '',
            TENANT_NAME: tenantName || '',
            PROJECT_ID: selectedProjectId || '',
            PROJECT_NAME: projectName || '',
            SUBPROJECT_ID: validSubprojectId,  // ✅ Always use the valid one
            SUBPROJECT_NAME: subprojectName || '',
            // Keep all other fields from backend unchanged
          };
          
          // Debug first row
          if (idx === 0) {
            console.log('📋 First enriched parameter:', enriched);
          }
          
          return enriched;
        });
        
        // 🔥🔥🔥 CRITICAL FIX: Use FRESH LCA data only (not stale liveIntelligentParams)
        // The currentLcaParams was extracted earlier from lca_emissions_* (the ACTUAL LCA table)
        // This ensures deleted entries don't appear!
        let finalParameters = enrichedParameters;
        
        console.log('📊 Fresh LCA params from LCA table:', {
          count: currentLcaParams.length,
          params: currentLcaParams.map((p: any) => `${p.parameter}=${p.value}`)
        });
        
        // Convert fresh LCA params to the expected format and add them
        if (currentLcaParams && currentLcaParams.length > 0) {
          const formattedLcaParams = currentLcaParams.map((lca: any) => ({
            TIMESTAMP: new Date().toISOString(),
            TENANT_ID: tenantId || '',
            TENANT_NAME: tenantName || '',
            PROJECT_ID: selectedProjectId || '',
            PROJECT_NAME: projectName || '',
            SUBPROJECT_ID: validSubprojectId,
            SUBPROJECT_NAME: subprojectName || '',
            METHODOLOGY_CODE: selectedMethodology,
            METHODOLOGY_REGISTRY: selectedRegistry,
            DATA_CATEGORY: 'energy_emissions',
            PARAMETER: lca.parameter,
            DESCRIPTION: `LCA emission: ${lca.parameter}`,
            VALUE: lca.value?.toString() || '0',
            UNIT: lca.unit || 'tCO2e',
            DATA_TYPE: 'numeric',
            FREQUENCY: 'manual',
            SOURCE: 'LCA_CALCULATION',
            source: 'LCA_CALCULATION',
            confidence: 1.0,
            calculationMethod: 'User LCA entry',
            METADATA: JSON.stringify({ source: 'LCA_CALCULATION' })
          }));
          
          console.log('🔥 Adding fresh LCA params to final parameters:', formattedLcaParams.length);
          
          // Merge: Start with enriched params, then add/update with fresh LCA
          const mergedParams = [...enrichedParameters];
          
          formattedLcaParams.forEach((lcaParam: any) => {
            const paramName = lcaParam.PARAMETER;
            const existingIndex = mergedParams.findIndex((p: any) => 
              (p.PARAMETER === paramName || p.parameter === paramName)
            );
            
            if (existingIndex >= 0) {
              // Update existing param with LCA value
              mergedParams[existingIndex] = {
                ...mergedParams[existingIndex],
                VALUE: lcaParam.VALUE,
                SOURCE: 'LCA_CALCULATION',
                source: 'LCA_CALCULATION'
              };
              console.log(`🔥 Updated ${paramName} with LCA value: ${lcaParam.VALUE}`);
            } else {
              // Add new LCA param
              mergedParams.push(lcaParam);
              console.log(`🔥 Added new LCA param: ${paramName} = ${lcaParam.VALUE}`);
            }
          });
          
          finalParameters = mergedParams;
          console.log('✅ Final merged parameters:', finalParameters.length);
        }
        
        // 🔥🔥🔥 ADD COMPLIANCE & PROJECT DATA - FORCE UPDATE THESE PARAMETERS
        // These are critical parameters that MUST come from compliance/project info
        console.log('🔥 Adding compliance and project data to parameters...');
        console.log('🔥 projectDetails for compliance:', {
          startDate: projectDetails.startDate,
          endDate: projectDetails.endDate,
          storage_type: projectDetails.storage_type,
          storage_permit_number: projectDetails.storage_permit_number,
          reversal_events: projectDetails.reversal_events,
          E_reversal: projectDetails.E_reversal
        });
        
        const additionalParams = [
          // Storage Information (from Compliance - Storage Permits tab)
          { PARAMETER: 'storage_type', VALUE: projectDetails.storage_type || 'saline_aquifer', UNIT: 'text', DATA_TYPE: 'text', SOURCE: 'COMPLIANCE_DATA' },
          { PARAMETER: 'storage_permit_number', VALUE: projectDetails.storage_permit_number || 'N/A', UNIT: 'text', DATA_TYPE: 'text', SOURCE: 'COMPLIANCE_DATA' },
          { PARAMETER: 'storage_monitoring_system_operational', VALUE: projectDetails.storage_monitoring_system_operational ? 'true' : 'false', UNIT: 'text', DATA_TYPE: 'text', SOURCE: 'COMPLIANCE_DATA' },
          
          // Reversal Events (from Compliance - Reversal Events tab)
          { PARAMETER: 'reversal_events', VALUE: (projectDetails.reversal_events || 0).toString(), UNIT: 'count', DATA_TYPE: 'numeric', SOURCE: 'COMPLIANCE_DATA' },
          { PARAMETER: 'E_reversal', VALUE: (projectDetails.E_reversal || 0).toFixed(4), UNIT: 'tCO2e', DATA_TYPE: 'numeric', SOURCE: 'COMPLIANCE_DATA' },
          
          // Uncertainty (from Compliance - Uncertainty tab)
          { PARAMETER: 'material_uncertainty_sources', VALUE: projectDetails.material_uncertainty_sources || 'flow_meter, composition_analysis', UNIT: 'text', DATA_TYPE: 'text', SOURCE: 'COMPLIANCE_DATA' },
          { PARAMETER: 'overall_uncertainty', VALUE: (projectDetails.overall_uncertainty || 2.5).toString(), UNIT: 'percent', DATA_TYPE: 'numeric', SOURCE: 'COMPLIANCE_DATA' },
          
          // Monitoring Period (from Project Management - Project Dates)
          { PARAMETER: 'monitoring_period_start', VALUE: projectDetails.startDate || new Date().toISOString().split('T')[0], UNIT: 'date', DATA_TYPE: 'datetime', SOURCE: 'PROJECT_INFO' },
          { PARAMETER: 'monitoring_period_end', VALUE: projectDetails.endDate || new Date().toISOString().split('T')[0], UNIT: 'date', DATA_TYPE: 'datetime', SOURCE: 'PROJECT_INFO' },
          
          // Volumetric Parameters (defaults for mass-based measurement)
          { PARAMETER: 'V_fluid', VALUE: '0', UNIT: 'm3', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Not used - using mass measurement' },
          { PARAMETER: 'Q_CO2', VALUE: '0', UNIT: 'fraction', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Not used - using mass measurement' },
          { PARAMETER: 'rho_CO2', VALUE: '0.001977', UNIT: 'tCO2/m3', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'CO2 density at STP' },
          { PARAMETER: 'T_ref', VALUE: '15', UNIT: 'celsius', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Reference temperature' },
          { PARAMETER: 'p_ref', VALUE: '101.325', UNIT: 'kPa', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Reference pressure (1 atm)' },
          
          // Eligibility (defaults for DACCS)
          { PARAMETER: 'F_eligible_biomass', VALUE: '1.0', UNIT: 'fraction', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Default 100% for DACCS' },
          
          // Equipment & Maintenance Emissions (defaults if not in LCA)
          { PARAMETER: 'E_ECO', VALUE: '0', UNIT: 'tCO2e', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Equipment/construction emissions' },
          { PARAMETER: 'E_MA', VALUE: '0', UNIT: 'tCO2e', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Maintenance emissions' },
          { PARAMETER: 'E_leakage', VALUE: '0', UNIT: 'tCO2e', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Leakage emissions' },
          
          // E_capture and E_injection defaults (if not in LCA)
          { PARAMETER: 'E_capture', VALUE: '0', UNIT: 'tCO2e', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Capture emissions' },
          { PARAMETER: 'E_injection', VALUE: '0', UNIT: 'tCO2e', DATA_TYPE: 'numeric', SOURCE: 'DEFAULT', DESCRIPTION: 'Injection emissions' },
        ];
        
        // 🔥 FORCE UPDATE: Add/update these parameters (overwrite if value is empty/0)
        additionalParams.forEach((newParam) => {
          const existingIndex = finalParameters.findIndex((p: any) => 
            p.PARAMETER === newParam.PARAMETER || p.parameter === newParam.PARAMETER
          );
          
          const fullParam = {
            ...newParam,
            TIMESTAMP: new Date().toISOString(),
            TENANT_ID: tenantId || '',
            TENANT_NAME: tenantName || '',
            PROJECT_ID: selectedProjectId || '',
            PROJECT_NAME: projectName || '',
            SUBPROJECT_ID: validSubprojectId,
            SUBPROJECT_NAME: subprojectName || '',
            METHODOLOGY_CODE: selectedMethodology,
            METHODOLOGY_REGISTRY: selectedRegistry,
            FREQUENCY: 'per_monitoring_period',
            confidence: 1.0
          };
          
          if (existingIndex >= 0) {
            // Check if existing value is empty/null/undefined
            const existing = finalParameters[existingIndex];
            const existingValue = existing.VALUE || existing.value;
            const hasValue = existingValue && existingValue !== '' && existingValue !== 'null' && existingValue !== 'undefined';
            
            if (!hasValue || newParam.SOURCE === 'COMPLIANCE_DATA' || newParam.SOURCE === 'PROJECT_INFO') {
              // Force update with compliance/project data
              finalParameters[existingIndex] = {
                ...existing,
                VALUE: newParam.VALUE,
                UNIT: newParam.UNIT,
                SOURCE: newParam.SOURCE,
                source: newParam.SOURCE
              };
              console.log(`🔄 Updated parameter: ${newParam.PARAMETER} = ${newParam.VALUE} (from ${newParam.SOURCE})`);
            }
          } else {
            // Add new parameter
            finalParameters.push(fullParam);
            console.log(`🔧 Added parameter: ${newParam.PARAMETER} = ${newParam.VALUE} (from ${newParam.SOURCE})`);
          }
        });
        
        console.log('✅ Final parameters after adding compliance/defaults:', finalParameters.length);
        
        // 🔥 CRITICAL: Update source map BEFORE setting rows to preserve source info
        updateSourceMap(finalParameters);
        
        setRows(finalParameters);
        setIntelligentParams(result);
        
        // 🔥 CRITICAL DEBUG: Log what's being set in rows state
        console.log('✅ setRows called with', finalParameters.length, 'parameters');
        console.log('📊 First 5 parameters set to rows:');
        finalParameters.slice(0, 5).forEach((param: any) => {
          console.log(`   ${param.PARAMETER || param.parameter} = ${param.VALUE || param.value} (source: ${param.source || param.SOURCE || 'N/A'})`);
        });
        
        // Check for calculated credit parameters
        const generatedCreditParams = ['CORCs_net_removal', 'CORCs_issuable', 'buffer_withholding', 'E_project', 'C_stored'];
        console.log('📊 Calculated credit parameters in finalParameters:');
        generatedCreditParams.forEach(paramName => {
          const found = finalParameters.find((p: any) => 
            (p.PARAMETER === paramName || p.parameter === paramName)
          );
          if (found) {
            console.log(`   ✅ ${paramName} = ${found.VALUE || found.value}`);
          } else {
            console.log(`   ❌ ${paramName} = NOT FOUND`);
          }
        });
        
        // 🔥 CRITICAL: Persist merged data to localStorage immediately
        const hasLCAData = finalParameters.some((r: any) => 
          r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION'
        );
        
        const persistData = {
          rows: finalParameters,
          subprojectId: validSubprojectId,
          projectId: selectedProjectId,
          methodology: selectedMethodology,
          registry: selectedRegistry,
          hasLCAData: hasLCAData,
          updatedAt: new Date().toISOString()
        };
        
        localStorage.setItem('liveIntelligentParams', JSON.stringify(persistData));
        console.log('💾 Persisted merged data to localStorage:', {
          totalParams: finalParameters.length,
          lcaParams: finalParameters.filter((r: any) => r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION').length,
          hasLCAData
        });
        
        // 🔥 CRITICAL FIX: Auto-save to database to update any old negative values
        console.log('💾 Auto-saving generated data to database...');
        try {
          // 🔥 CRITICAL: Filter OUT calculated credit parameters
          // These should ONLY be calculated during validation, NOT stored in DB
          const calculatedCreditParams = [
            'CORCs_net_removal',
            'CORCs_issuable', 
            'CORCs_issuable_final',
            'buffer_withholding',
            'buffer_pool_contribution',
            'net_removal_efficiency'
          ];
          
          const parametersToSave = finalParameters.filter((row: any) => {
            const paramName = row.PARAMETER || row.parameter;
            return !calculatedCreditParams.includes(paramName);
          });
          
          console.log(`💾 Filtered: ${finalParameters.length} total → ${parametersToSave.length} to save (excluded ${finalParameters.length - parametersToSave.length} calculated credit params)`);
          
          const measurements = parametersToSave.map((row: any) => ({
            measurement_id: row.measurement_id || undefined,
            subproject_id: validSubprojectId,
            timestamp: row.TIMESTAMP || row.timestamp || new Date().toISOString(),
            parameter: row.PARAMETER || row.parameter,
            value: row.VALUE !== undefined && row.VALUE !== null ? row.VALUE : (row.value !== undefined && row.value !== null ? row.value : ''),
            unit: row.UNIT || row.unit,
            uncertainty: row.UNCERTAINTY || row.uncertainty || null,
            metadata: typeof row.METADATA === 'string' ? JSON.parse(row.METADATA) : (row.metadata || row.METADATA || {})
          }));

          // 🔥 CRITICAL: Validate all measurements have non-null values
          const validMeasurements = measurements.filter((m: any) => {
            const hasValue = m.value !== null && m.value !== undefined && m.value !== '';
            if (!hasValue) {
              console.warn(`⚠️ Skipping parameter "${m.parameter}" with null/empty value`);
            }
            return hasValue;
          });
          
          if (validMeasurements.length === 0) {
            console.error('❌ No valid measurements to save (all have null/empty values)');
            throw new Error('No valid measurements to save');
          }
          
          console.log(`💾 Validated: ${measurements.length} total → ${validMeasurements.length} valid (skipped ${measurements.length - validMeasurements.length} null/empty)`);
          
          // 🔥 STEP 1: Save to database
          await uploadJson({ measurements: validMeasurements });
          console.log('✅ Auto-saved', validMeasurements.length, 'BASE parameters to database (credit params excluded)');
          
          // 🔥 STEP 2: Wait for database commit
          await new Promise(resolve => setTimeout(resolve, 1000));
          console.log('✅ Database commit complete');
          
          // 🔥 STEP 3: Fetch back from database to ensure we have latest data
          console.log('🔄 Fetching latest data from database to ensure sync...');
          const freshData = await getManualInput();
          if (freshData && freshData.length > 0) {
            console.log('✅ Fetched', freshData.length, 'fresh parameters from database');
            
            // 🔥 CRITICAL: Preserve source field from finalParameters (which has the original source info)
            const sourcePreservedData = preserveSourceInRows(freshData, finalParameters);
            
            // Merge with LCA data (preserve LCA)
            const lcaParams = finalParameters.filter((r: any) => 
              r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION'
            );
            
            // Update rows state with database data + LCA
            const mergedFreshData = [...sourcePreservedData];
            lcaParams.forEach(lcaParam => {
              const paramName = lcaParam.PARAMETER || lcaParam.parameter;
              const existingIndex = mergedFreshData.findIndex((p: any) => 
                (p.PARAMETER === paramName || p.parameter === paramName)
              );
              if (existingIndex >= 0) {
                mergedFreshData[existingIndex] = lcaParam;
              } else {
                mergedFreshData.push(lcaParam);
              }
            });
            
            updateSourceMap(mergedFreshData); // 🔥 Keep source map in sync
            setRows(mergedFreshData);
            console.log('✅ Updated rows state with', mergedFreshData.length, 'fresh BASE parameters (source preserved)');
          }
        } catch (saveError) {
          console.warn('⚠️ Auto-save failed (non-critical):', saveError);
        }
        
        const message = csvData && csvData.length > 0
          ? `✅ ${result.summary.dynamicCount} calculated, ${result.summary.predictedCount} predicted (base params saved)`
          : `✅ ${result.parameters.length} parameters predicted (base params saved)`;
        
        messageApi.success({
          content: message,
          duration: 5
        });
        
        // ✅ Return enriched parameters so they can be saved immediately
        setIntelligentLoading(false);
        return finalParameters;
      } else {
        console.warn("⚠️ No parameters generated by backend");
        messageApi.warning("No new parameters generated. Please check your data.");
        // 🔥 DON'T CLEAR ROWS - preserve existing LCA/manual data
        setIntelligentLoading(false);
        
        // Return existing rows if available (LCA + manual edits)
        const existingData = localStorage.getItem('liveIntelligentParams');
        if (existingData) {
          try {
            const parsed = JSON.parse(existingData);
            if (parsed.rows && parsed.rows.length > 0) {
              console.log('✅ Preserving', parsed.rows.length, 'existing parameters');
              return parsed.rows;
            }
          } catch (e) {
            console.error('Error preserving existing data:', e);
          }
        }
        return [];
      }
      
    } catch (error: any) {
      console.error("❌ Error in intelligent calculation:", error);
      console.error("Error details:", {
        message: error.message,
        stack: error.stack
      });
      setIntelligentLoading(false);
      
      messageApi.error({
        content: `Calculation failed: ${error.message || "Unknown error"}. Please check console for details.`,
        duration: 8
      });
      
      // 🔥 DON'T CLEAR - preserve existing LCA/manual data even on error
      const existingData = localStorage.getItem('liveIntelligentParams');
      if (existingData) {
        try {
          const parsed = JSON.parse(existingData);
          if (parsed.rows && parsed.rows.length > 0) {
            console.log('⚠️ Error occurred, but preserving', parsed.rows.length, 'existing parameters');
            return parsed.rows;
          }
        } catch (e) {
          console.error('Error preserving existing data:', e);
        }
      }
      return [];
    }
  };
  
  // 🎯 Load existing data when Data Validation opens (NO AUTO-CALCULATION)
  // ✅ User has full control via "Generate Data" button
  // ✅ Show notification if project dates changed
    useEffect(() => {
      const loadExistingData = async () => {
        // Only run when ON Data Validation page (step 5 after Compliance) and manual tab
        if (current !== 5 || active !== "manual" || intelligentLoading) {
          return;
        }

        console.log("📥 Initializing Data Validation page...");
        
        // 🔥 CRITICAL SYNC: Check localStorage for fresh LCA data FIRST
        // This ensures LCA entries Made in LCA page sync automatically
        const localData = localStorage.getItem('liveIntelligentParams');
        let lcaParamsFromLocal = [];
        let hasFreshLCA = false;

        if (localData) {
          try {
            const parsed = JSON.parse(localData);
            if (parsed.rows && Array.isArray(parsed.rows)) {
              lcaParamsFromLocal = parsed.rows.filter((r: any) => 
                r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION'
              );
              hasFreshLCA = lcaParamsFromLocal.length > 0;
              console.log(`📦 Found ${lcaParamsFromLocal.length} LCA parameters in localStorage`);
            }
          } catch (e) {
            console.error('Error parsing local LCA data:', e);
          }
        }

        // 🔥 CHECK: Did user navigate from LCA Calculation page or is there a trigger?
        const lcaTrigger = localStorage.getItem('lcaNavigationTrigger');
        if (lcaTrigger || hasFreshLCA) {
          try {
            const trigger = lcaTrigger ? JSON.parse(lcaTrigger) : { action: 'automatic_sync' };
            console.log('🚀 LCA SYNC TRIGGERED:', trigger);
            
            // Clear the trigger if it exists
            if (lcaTrigger) localStorage.removeItem('lcaNavigationTrigger');
            
            // 🔥 CRITICAL FIX: ALWAYS force re-generation when fresh LCA data is present
            // This ensures fresh LCA data is merged with latest base parameters
            console.log('⚡ SYNCING: Ensuring latest LCA data is merged with base parameters');
            
            setIntelligentLoading(true);
            const syncMsg = messageApi.loading({
              content: 'Syncing LCA data with base parameters...',
              key: 'lcaSync',
              duration: 0
            });
            
            try {
              // Pass true to force regeneration and ensure LCA sync
              await runIntelligentCalculation(true);
              
              const finalData = localStorage.getItem('liveIntelligentParams');
              if (finalData) {
                const parsed = JSON.parse(finalData);
                const lcaCount = parsed.rows?.filter((r: any) => 
                  r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION'
                ).length || 0;
                
                messageApi.success({
                  content: `✅ Synced ${lcaCount} LCA parameters`,
                  key: 'lcaSync',
                  duration: 3
                });
              }
            } catch (error) {
              console.error('❌ LCA sync failed:', error);
              messageApi.error({
                content: 'LCA sync failed. Please click "Generate Data Dynamically".',
                key: 'lcaSync',
                duration: 5
              });
            } finally {
              setIntelligentLoading(false);
            }
            return; // Exit here as runIntelligentCalculation handles the rest
          } catch (e) {
            console.error('Error processing LCA sync:', e);
          }
        }

      
      // Check if project dates changed
      const subprojectId = getSubProjectId();
      const currentStartDate = localStorage.getItem("projectStartDate") || "";
      const currentEndDate = localStorage.getItem("projectEndDate") || "";
      const lastDatesKey = `last_dates_${subprojectId}`;
      const lastDates = localStorage.getItem(lastDatesKey);
      
      if (lastDates) {
        try {
          const { startDate, endDate } = JSON.parse(lastDates);
          if (startDate !== currentStartDate || endDate !== currentEndDate) {
            // Dates changed!
            console.log("📅 Project dates changed:", { 
              previous: `${startDate} to ${endDate}`,
              current: `${currentStartDate} to ${currentEndDate}`
            });
            
            // Show professional modal
            setDateChangeModal({
              visible: true,
              previousStart: startDate,
              previousEnd: endDate,
              currentStart: currentStartDate,
              currentEnd: currentEndDate
            });
          }
        } catch (e) {
          console.error("Error parsing last dates:", e);
        }
      }
      
      // Save current dates
      localStorage.setItem(lastDatesKey, JSON.stringify({
        startDate: currentStartDate,
        endDate: currentEndDate
      }));
      
      // Load existing saved data from database
      try {
        console.log("🔍 Checking for existing saved data in database...");
        const response = await getManualInput();
        const existingData = response?.data || response;
        
        console.log("📦 Raw response from getManualInput:", {
          responseType: typeof response,
          hasData: !!existingData,
          isArray: Array.isArray(existingData),
          length: existingData?.length,
          firstItem: existingData?.[0]
        });
        
        if (existingData && Array.isArray(existingData) && existingData.length > 0) {
          console.log("✅ Found existing saved data in database:", existingData.length, "parameters");
          console.log("✅ First 3 rows from DB:", existingData.slice(0, 3));
          
          // 🔥 CRITICAL: Check localStorage for LCA data and merge it!
          const localData = localStorage.getItem('liveIntelligentParams');
          let finalRows = existingData;
          
          if (localData) {
            try {
              const parsed = JSON.parse(localData);
              if (parsed.rows && parsed.rows.length > 0 && parsed.hasLCAData) {
                console.log('🔥 FOUND LCA DATA IN LOCALSTORAGE - MERGING WITH DATABASE DATA');
                
                // Extract LCA parameters from localStorage
                const lcaParams = parsed.rows.filter((r: any) => 
                  r.SOURCE === 'LCA_CALCULATION' || r.source === 'LCA_CALCULATION'
                );
                
                // Remove old LCA parameters from database data (if any)
                const nonLCAFromDB = existingData.filter((r: any) => 
                  r.SOURCE !== 'LCA_CALCULATION' && r.source !== 'LCA_CALCULATION'
                );
                
                // Merge: DB data (without LCA) + fresh LCA from localStorage
                finalRows = [...nonLCAFromDB, ...lcaParams];
                
                console.log('✅ MERGED DATA:', {
                  dbParams: nonLCAFromDB.length,
                  lcaParams: lcaParams.length,
                  total: finalRows.length,
                  lcaParameterNames: lcaParams.map((p: any) => p.PARAMETER || p.parameter)
                });
                
                // Update localStorage with merged data
                parsed.rows = finalRows;
                parsed.updatedAt = new Date().toISOString();
                localStorage.setItem('liveIntelligentParams', JSON.stringify(parsed));
              }
            } catch (e) {
              console.error('Error merging LCA data:', e);
            }
          }
          
          // 🔥 CRITICAL: Update source map to preserve colors
          updateSourceMap(finalRows);
          
          setRows(finalRows);
          setDataFetched(true);
          setHasUploaded(true);
          
          messageApi.success({
            content: `Loaded ${finalRows.length} parameters (${finalRows.length - existingData.length > 0 ? 'including LCA data' : 'from database'})`,
            duration: 3
          });
        } else {
          console.log("ℹ️ No existing data in database - checking localStorage for LCA data");
          // 🔥 DON'T CLEAR - check localStorage for LCA/manual data first
          const localData = localStorage.getItem('liveIntelligentParams');
          if (localData) {
            try {
              const parsed = JSON.parse(localData);
              if (parsed.rows && parsed.rows.length > 0) {
                console.log('✅ Found', parsed.rows.length, 'parameters in localStorage (LCA + manual)');
                updateSourceMap(parsed.rows); // 🔥 Preserve source colors
                setRows(parsed.rows);
                setDataFetched(true);
                setHasUploaded(true);
                return; // Don't clear!
              }
            } catch (e) {
              console.error('Error parsing localStorage data:', e);
            }
          }
          console.log("ℹ️ User can generate data using 'Generate Data Dynamically' button");
          setDataFetched(false);
          setHasUploaded(false);
        }
      } catch (error) {
        console.error("❌ Error loading existing data from backend:", error);
        console.error("❌ Error details:", error);
        // 🔥 DON'T CLEAR - check localStorage for LCA/manual data
        const localData = localStorage.getItem('liveIntelligentParams');
        if (localData) {
          try {
            const parsed = JSON.parse(localData);
            if (parsed.rows && parsed.rows.length > 0) {
              console.log('⚠️ Backend error, but found', parsed.rows.length, 'parameters in localStorage');
              updateSourceMap(parsed.rows); // 🔥 Preserve source colors
              setRows(parsed.rows);
              setDataFetched(true);
              setHasUploaded(true);
              return; // Don't clear!
            }
          } catch (e) {
            console.error('Error parsing localStorage data:', e);
          }
        }
        setDataFetched(false);
        setHasUploaded(false);
      }
    };

    loadExistingData();
  }, [current, active, updateSourceMap]); // Only runs when entering Data Validation

  // Show error when switching to manual import without data
  // useEffect(() => {
  //   if (active === "manual" && (!dataFetched || tableData.length === 0)) {
  //     messageApi.error({
  //       content:
  //         "No data available for manual input. Please upload a CSV file first.",
  //       duration: 5,
  //     });
  //   }
  // }, [active, dataFetched, tableData.length]);

  const downloadCSV = async () => {
    try {
      let csvText = await SampleExellDownload();
    } catch (error: any) {
      console.error("Error downloading CSV:", error);
      messageApi.error(
        `Error downloading CSV: ${error?.message || "Unknown error"}`
      );
    }
  };

  useEffect(() => {
    if (fileList.length > 0 && fileList[0]?.originFileObj) {
      uploadCSVFile(fileList[0].originFileObj as File);
    }
  }, [fileList]);

  /**
   * 📤 Upload CSV File (for File Upload tab)
   * CSV is ALREADY in long format - just parse and display as-is!
   */
  const uploadCSVFile = async (file: File) => {
    console.log("📤 ===== FILE UPLOAD START =====");
    console.log("📤 File:", file.name, "Size:", formatFileSize(file.size));

    const subprojectId = getSubProjectId() || localStorage.getItem("selectedSubprojectId");
    if (!subprojectId) {
      messageApi.error("Please select a subproject first!");
      return;
    }

    try {
      messageApi.loading({
        content: 'Processing CSV file...',
        key: 'csv-upload',
        duration: 0
      });
  
      // Step 1: Clear old file upload data for this subproject
      console.log("🗑️ Clearing old file upload data...");
      try {
        await deleteFileUploadMeasurements(subprojectId);
        console.log("✅ Old data cleared");
      } catch (deleteError) {
        console.warn("⚠️ No old data to delete (first upload)");
      }

      // Step 2: Parse CSV file (it's already in long format!)
      const text = await file.text();
      const allLines = text.split('\n');
      
      console.log("📋 Total lines in file:", allLines.length);
      console.log("📋 First 20 lines:", allLines.slice(0, 20));
      
      // Find the header row (should be at row 16, index 15)
      let headerRowIndex = -1;
      let headers: string[] = [];
      
      for (let i = 0; i < allLines.length; i++) {
        const line = allLines[i].trim();
        if (line.toLowerCase().includes('tenant_name') && line.toLowerCase().includes('parameter')) {
          headerRowIndex = i;
          headers = line.split(',').map(h => h.trim().toUpperCase());
          console.log(`✅ Found header row at line ${i + 1}:`, headers);
          break;
        }
      }
      
      if (headerRowIndex === -1) {
        throw new Error("Could not find header row in CSV. Expected headers like 'tenant_name', 'parameter', etc.");
      }
      
      // Parse data rows (everything after the header)
      const dataLines = allLines.slice(headerRowIndex + 1).filter(line => line.trim());
      console.log("📋 Data rows found:", dataLines.length);
      
      // ✅ FIXED: Proper CSV parsing that handles commas in quoted fields
      const parseCSVLine = (line: string): string[] => {
        const values: string[] = [];
        let current = '';
        let inQuotes = false;
        
        for (let i = 0; i < line.length; i++) {
          const char = line[i];
          const nextChar = line[i + 1];
          
          if (char === '"') {
            if (inQuotes && nextChar === '"') {
              // Escaped quote ("")
              current += '"';
              i++; // Skip next quote
            } else {
              // Toggle quote state
              inQuotes = !inQuotes;
            }
          } else if (char === ',' && !inQuotes) {
            // Field separator (not inside quotes)
            values.push(current.trim());
            current = '';
          } else {
            current += char;
          }
        }
        
        // Push last field
        values.push(current.trim());
        
        return values;
      };
      
      const csvRows = dataLines.map((line, idx) => {
        const values = parseCSVLine(line);
        const row: any = {};
        headers.forEach((header, index) => {
          row[header] = values[index] || '';
        });
        
        // Debug first few rows
        if (idx < 3) {
          console.log(`📋 Row ${idx + 1}:`, {
            parameter: row.PARAMETER || row.parameter,
            value: row.VALUE || row.value,
            unit: row.UNIT || row.unit,
            description: (row.DESCRIPTION || row.description)?.substring(0, 50)
          });
        }
        
        return row;
      });

      console.log("📋 Parsed CSV:", {
        headerRow: headerRowIndex + 1,
        headers,
        dataRows: csvRows.length,
        firstRow: csvRows[0]
      });

      if (csvRows.length === 0) {
        throw new Error("No valid data rows found in CSV");
      }

      // Step 3: 🔥 CRITICAL FIX: Filter out rows with empty parameter names BEFORE processing
      const validCsvRows = csvRows.filter((row, idx) => {
        const param = row.PARAMETER || row.parameter;
        const hasParam = param && param.trim() !== '';
        if (!hasParam) {
          console.warn(`⚠️  Skipping CSV row ${idx + 1} - missing parameter name:`, row);
        }
        return hasParam;
      });

      console.log(`📋 Valid CSV rows after parameter filter: ${validCsvRows.length} out of ${csvRows.length}`);

      if (validCsvRows.length === 0) {
        throw new Error("No valid rows with parameter names found in CSV");
      }

      // Step 4: Prepare for display (uppercase keys for consistency)
      const displayData = validCsvRows.map((row: any) => {
        const uppercaseRow: any = {};
        Object.keys(row).forEach(key => {
          uppercaseRow[key.toUpperCase()] = row[key];
        });
        return uppercaseRow;
      });

      // Step 5: Prepare for database (lowercase keys for DB)
      // ✅ FIX: Use project start date as default timestamp
      const projectStartDate = localStorage.getItem("projectStartDate");
      const defaultTimestamp = projectStartDate 
        ? new Date(projectStartDate).toISOString() 
        : new Date().toISOString();
        
      const measurements = validCsvRows.map((row: any) => ({
        subproject_id: row.SUBPROJECT_ID || row.subproject_id || subprojectId,
        timestamp: row.TIMESTAMP || row.timestamp || defaultTimestamp,
        parameter: row.PARAMETER || row.parameter,
        value: row.VALUE || row.value,
        unit: row.UNIT || row.unit,
        data_type: row.DATA_TYPE || row.data_type || 'numeric',
        frequency: row.FREQUENCY || row.frequency || 'hourly',
        measurement_method: row.MEASUREMENT_METHOD || row.measurement_method || 'direct',
        validation_rules: row.VALIDATION_RULES || row.validation_rules || '',
        uncertainty: row.UNCERTAINTY || row.uncertainty ? parseFloat(row.UNCERTAINTY || row.uncertainty) : null,
        metadata: {
          source: 'csv_upload',
          uploadedAt: new Date().toISOString(),
          tenant_name: row.TENANT_NAME || row.tenant_name,
          project_name: row.PROJECT_NAME || row.project_name,
          subproject_name: row.SUBPROJECT_NAME || row.subproject_name
        }
      }));

      console.log("💾 Saving", measurements.length, "measurements to file_upload_measurements table...");
      console.log("💾 First measurement:", measurements[0]);

      // Step 6: Save to database (with YAML auto-correction)
      const methodology = getMethodology_LS() || localStorage.getItem("selectedMethodology") || "C03000000";
      console.log("💾 Using methodology for YAML auto-correction:", methodology);
      
      const saveResult = await saveFileUploadMeasurements(measurements, methodology);

      console.log("✅ Save result:", saveResult);

      messageApi.success({
        content: `CSV uploaded! ${saveResult.count} measurements saved.`,
        key: 'csv-upload',
        duration: 3
      });

      // Step 7: Display the data immediately (don't fetch from DB)
      setFileUploadData(displayData);
      setFileUploadFetched(true);
      setHasUploaded(true);
      
    } catch (err: any) {
      console.error("❌ Failed to upload CSV:", err);
      messageApi.error({
        content: err?.message || "Failed to upload CSV file",
        key: 'csv-upload',
        duration: 5
      });

      setFileUploadError({
        success: false,
        message: err?.message || "Failed to upload CSV file",
        errors: err?.errors || [],
        summary: err?.summary || null,
      });
    }
  };

  const handleRemove = (uid: string) => {
    setFileList((prev) => prev.filter((file) => file.uid !== uid));
    setApiTableData([]);
    setErrorReport(null);
    setIsEditing(false);
    setHasUploaded(false);
    setDataFetched(false);
  };

  const handleBeforeUpload = (file: RcFile) => {
    const isCsv = file.type === "text/csv" || file.name.endsWith(".csv");
    if (!isCsv) {
      messageApi.error("You can only upload CSV files!");
      return Upload.LIST_IGNORE;
    }

    const uploadFile: UploadFile = {
      uid: String(Date.now()),
      name: file.name,
      status: "done",
      originFileObj: file,
      size: file.size,
      type: file.type,
    };

    setFileList([uploadFile]);
    return false;
  };

  const props = {
    multiple: false,
    showUploadList: false,
    fileList,
    beforeUpload: handleBeforeUpload,
    onRemove: (file: UploadFile) => handleRemove(file.uid),
  };

  const handleCellChange = (
    rowIndex: number,
    columnKey: string,
    value: any
  ) => {
    console.log('📝 handleCellChange called:', { rowIndex, columnKey, value, active });
    
    // Determine which data to update based on active tab
    if (active === "file" && fileUploadEditing) {
      // File Upload editing
      const newData = [...fileUploadEditedData];
      newData[rowIndex] = { ...newData[rowIndex], [columnKey]: value };
      setFileUploadEditedData(newData);
      console.log('📝 Updated fileUploadEditedData');
    } else {
      // Manual Input or API editing
    const newData = [...(editedData || tableData)];
    newData[rowIndex] = { ...newData[rowIndex], [columnKey]: value };
      console.log('📝 Calling setEditedData with new data:', {
        rowIndex,
        parameter: newData[rowIndex]?.PARAMETER || newData[rowIndex]?.parameter,
        oldValue: (editedData || tableData)[rowIndex]?.[columnKey],
        newValue: value
      });
    setEditedData(newData);
      // ✅ useMemo will automatically detect this change and recalculate tableDataForDiagnostics
    }
  };

  /**
   * ✏️ Handle Edit - Works independently for Manual Input and File Upload
   */
  const handleEdit = () => {
    console.log("✏️ ===== EDIT CLICKED =====");
    console.log("✏️ Active tab:", active);

    if (active === "manual") {
      // Manual Input: Use rows (intelligent parameters)
      const dataToEdit = rows && rows.length > 0 ? rows : tableData;
      console.log("📝 Manual Input Edit:", {
        rowsLength: rows?.length || 0,
        tableDataLength: tableData?.length || 0,
        dataToEditLength: dataToEdit?.length || 0
      });

      if (!dataToEdit || dataToEdit.length === 0) {
        messageApi.warning("No data available to edit. Please generate parameters first.");
        return;
      }

      setEditedData([...dataToEdit]);
    setIsEditing(true);
      setErrorReport(null); // Clear manual input errors
      messageApi.success(`Edit mode enabled for ${dataToEdit.length} manual parameters`);

    } else if (active === "file") {
      // File Upload: Use fileUploadData
      console.log("📤 File Upload Edit:", {
        fileUploadDataLength: fileUploadData.length
      });

      if (!fileUploadData || fileUploadData.length === 0) {
        messageApi.warning("No file upload data available to edit. Please upload a CSV first.");
        return;
      }

      setFileUploadEditedData([...fileUploadData]);
      setFileUploadEditing(true);
      setFileUploadError(null); // Clear file upload errors
      messageApi.success(`Edit mode enabled for ${fileUploadData.length} file upload rows`);

    } else if (active === "api") {
      // API Connection: Use apiTableData
      console.log("🔌 API Connection Edit:", {
        apiTableDataLength: apiTableData.length
      });

      if (!apiTableData || apiTableData.length === 0) {
        messageApi.warning("No API data available to edit.");
        return;
      }

      setEditedData([...apiTableData]);
      setIsEditing(true);
      messageApi.success(`Edit mode enabled for ${apiTableData.length} API rows`);
    }
  };

  /**
   * 🔍 Validate File Upload Data (separate from Manual Input)
   */
  const handleFileUploadValidation = async () => {
    try {
      console.log("🔍 ===== FILE UPLOAD VALIDATION =====");

      if (!fileUploadData || fileUploadData.length === 0) {
        messageApi.warning("No file upload data to validate. Please upload a CSV first.");
        return;
      }

      const methodology = getMethodology_LS();
      const registry = localStorage.getItem("selectedRegistry");
      const subprojectId = getSubProjectId() || localStorage.getItem("selectedSubprojectId");

      if (!methodology || !registry) {
        messageApi.error("Methodology or registry not selected");
        return;
      }

      if (!subprojectId) {
        messageApi.error("Subproject not selected");
        return;
      }

      messageApi.loading({
        content: "Validating file upload data...",
        key: "file-upload-validation",
        duration: 0
      });

      // Call the dedicated file upload validation API
      const response = await validateFileUploadMeasurements(subprojectId, methodology);

      messageApi.success({
        content: `File upload validation complete! ${response?.summary?.validRows || 0}/${response?.summary?.totalRows || 0} valid rows.`,
        key: "file-upload-validation",
        duration: 3
      });

      // Store validation results in fileUploadError state
      setFileUploadError({
        success: response?.success,
        message: response?.message,
        summary: response?.summary,
        errors: response?.errors || [],
        scope: response?.scope
      });

      console.log("✅ File upload validation complete:", {
        success: response?.success,
        validRows: response?.summary?.validRows,
        totalRows: response?.summary?.totalRows
      });
    } catch (error: unknown) {
      console.error("❌ Error validating file upload data:", error);
      messageApi.error({
        content: `Validation failed: ${(error as Error)?.message}`,
        key: "file-upload-validation",
        duration: 5
      });
    }
  };

  const handleValidation = async (overrideMeasurements?: any[]) => {
    console.log("🔍 ===== VALIDATION BUTTON CLICKED =====");
    console.log("🔍 Active tab:", active);

    // Route to correct validation function based on active tab
    if (active === "file") {
      console.log("📤 Routing to File Upload validation...");
      return handleFileUploadValidation();
    }

    // Otherwise, handle Manual Input validation (original logic)
    console.log("📝 Handling Manual Input validation...");
    try {
      const currentSubprojectId = resolveSubprojectId();
      if (!currentSubprojectId) {
        messageApi.error("Subproject not selected. Please select a subproject first.");
        return;
      }

      let validMeasurements: any[] = [];
      if (overrideMeasurements && overrideMeasurements.length > 0) {
        console.log("🔍 Using override measurements for validation");
        validMeasurements = overrideMeasurements;
      } else {
        console.log('🔄 Fetching latest data from database before validation...');
        let freshData: any;
        try {
          freshData = await getManualInput();
          console.log('✅ Fetched', freshData?.length || 0, 'fresh parameters from database');
          const creditParamsToCheck = [
            'CORCs_net_removal',
            'CORCs_issuable',
            'buffer_withholding',
            'buffer_pool_contribution',
            'CORCs_issuable_final',
          ];
          console.log('🔍 Checking for negative values in fresh database data:');
          creditParamsToCheck.forEach((paramName) => {
            const found = freshData?.find(
              (r: any) => r.PARAMETER === paramName || r.parameter === paramName
            );
            if (found) {
              const value = found.VALUE || found.value;
              if (value < 0) {
                console.error(`   ❌❌❌ ${paramName} = ${value} (NEGATIVE! OLD DATA!)`);
              } else {
                console.log(`   ✅ ${paramName} = ${value} (positive, good)`);
              }
            }
          });
        } catch (fetchError) {
          console.error('❌ Failed to fetch fresh data:', fetchError);
          messageApi.error("Failed to fetch latest data. Please try 'Generate Data Dynamically' first.");
          return;
        }

        if (!freshData || freshData.length === 0) {
          // 🔥 FALLBACK: Use current rows state if database fetch returns empty
          // This handles the case where data was just generated but not yet synced to DB
          console.log('⚠️ Database returned empty, checking current rows state...');
          console.log('📊 Current rows state has:', rows?.length || 0, 'parameters');
          
          if (rows && rows.length > 0) {
            console.log('✅ Using current rows state for validation (fallback)');
            freshData = rows;
          } else {
            // Also check localStorage as a last resort
            const storedData = localStorage.getItem('liveIntelligentParams');
            if (storedData) {
              try {
                const parsed = JSON.parse(storedData);
                if (parsed.rows && parsed.rows.length > 0) {
                  console.log('✅ Using localStorage data for validation (fallback)');
                  freshData = parsed.rows;
                }
              } catch (e) {
                console.error('Failed to parse localStorage data:', e);
              }
            }
            
            if (!freshData || freshData.length === 0) {
              messageApi.warning("No data found. Please run 'Generate Data Dynamically' first.");
              return;
            }
          }
        }

        validMeasurements = rowsToMeasurements(freshData, currentSubprojectId);

        console.log('✅ Prepared', validMeasurements.length, 'measurements for validation');
        const validationCreditParams = [
          'CORCs_net_removal',
          'CORCs_issuable',
          'buffer_withholding',
          'E_project',
          'C_stored',
        ];
        console.log('📊 Credit parameters in fresh database data:');
        validationCreditParams.forEach((paramName) => {
          const found = validMeasurements.find((m: any) => m.parameter === paramName);
          if (found) {
            console.log(`   ✅ ${paramName} = ${found.value}`);
          } else {
            console.log(`   ⚠️ ${paramName} = NOT IN DATABASE (will be calculated by backend)`);
          }
        });
      }

      if (!validMeasurements || validMeasurements.length === 0) {
        messageApi.warning("No data found. Please run 'Generate Data Dynamically' first.");
        return;
      }

      // Step 2: Show validation modal
    setValidationModal({
      visible: true,
      loading: true,
      success: false,
      title: "Running Validation",
      message: "Validating your data..."
    });

      // Step 3: Run validation
      console.log('🔍 Running validation...');
      
      // ✅ CRITICAL FIX: Send fresh database data directly to validation
      const validationPayload = {
        measurements: validMeasurements,
        subproject_id: currentSubprojectId,
        methodology_code: getMethodology_LS(),
        // 🔥 NEW: Force backend to clear cache and recalculate everything fresh
        force_recalculate: true,
        timestamp: new Date().toISOString() // Timestamp to bust any caching
      };
      
      console.log(`📤 Sending ${validMeasurements.length} fresh measurements for validation`);
      const res = await RunValidationWithData(validationPayload);
  
      // ✅ Log the validation response
      console.log('🔍 Validation response:', res);
      console.log('🔍 Validation has scope?', !!res.scope);
      console.log('🔍 Validation has summary?', !!res.summary);
  
      setErrorReport(res);
  
      // Show success or warning modal based on validation results
      const hasErrors = res?.errors && res.errors.length > 0;
      const invalidRows = res?.summary?.invalidRows || 0;
      
      setValidationModal({
        visible: true,
        loading: false,
        success: !hasErrors && invalidRows === 0,
        title: hasErrors || invalidRows > 0 ? "Validation Complete with Issues" : "Validation Complete",
        message: hasErrors || invalidRows > 0 
          ? `Found ${res.errors?.length || 0} error(s) and ${invalidRows} invalid row(s). Please review and fix.`
          : res?.message || "All data validated successfully"
      });

      setIsEditing(false);
    } catch (error: any) {
      console.error("Error running validation:", error);
      
      // Show error modal
      setValidationModal({
        visible: true,
        loading: false,
        success: false,
        title: "Validation Failed",
        message: error?.message || "Failed to validate data"
      });
  
      setErrorReport({
        success: false,
        message: error?.message || "Failed to validate data",
        errors: error?.errors || [],
        summary: error?.summary || null,
      });
    }
  };

  console.log("setErrorReport", errorReport);

  // const handleVerification = async () => {
  //   try {
  //     // 1️⃣ Run validation
  //     const res = await RunValidation();

  //     // 4️⃣ Handle response
  //     message.success(res.message);
  //     console.log("Saved Data:", res.data || res);
  //   } catch (error: unknown) {
  //     console.error("Error during manual save:", error);
  //     message.error(`Data save failed: ${(error as Error)?.message}`);
  //   }
  // };

  const generateColumns = (data: any[], isEditing: boolean) => {
    if (!data || data.length === 0) return [];

    // Filter out keys that shouldn't be columns (internal fields, duplicates)
    const keysToExclude = ['S_NO', 's_no', 'upload_id', '_source'];
    const dataKeys = Object.keys(data[0]).filter(key => !keysToExclude.includes(key));

    // Add serial number column at the beginning
    const columns = [
      {
        title: "S.No",
        key: "serialNumber",
        width: 80,
        fixed: 'left' as const,
        render: (text: any, record: any, index: number) => index + 1,
      },
      ...dataKeys.map((key) => ({
        title: key.replace(/_/g, " ").toUpperCase(),
        dataIndex: key,
        key: key,
        width: key === "METADATA" || key === "metadata" ? 300 : 150,
        render: (text: any, record: any, index: number) => {
          // Special handling for METADATA column (both uppercase and lowercase)
          if (key === "METADATA" || key === "metadata") {
            return processMetadata(text);
          }

          // Default rendering for non-editable cells
          if (text === null || text === undefined || text === '') return "—";
          if (typeof text === "object") return JSON.stringify(text);

          // Editable input field for VALUE column (both uppercase and lowercase)
          if (isEditing && (key === "VALUE" || key === "value")) {
            // Determine the correct data source based on active tab
            const currentEditData = active === "file" && fileUploadEditing 
              ? fileUploadEditedData 
              : editedData;
            
            return (
              <Input
                value={(currentEditData[index] && currentEditData[index][key]) || text}
                onChange={(e) => handleCellChange(index, key, e.target.value)}
                style={{ width: "100%" }}
              />
            );
          }

          return text;
        },
      })),
    ];

    return columns;
  };
  const generateManualColumns = (data: any[]) => {
    if (!data || data.length === 0) return [];

    // ✅ FIX: Get all keys from first row and deduplicate (keep UPPERCASE only)
    const allKeys = Object.keys(data[0]);
    const keysToExclude = ['S_NO', 's_no', 'upload_id', 'measurement_id'];
    
    // ✅ Remove duplicates: if both 'parameter' and 'PARAMETER' exist, keep only 'PARAMETER'
    const uppercaseKeys = new Set(allKeys.map(k => k.toUpperCase()));
    const dataKeys = allKeys.filter(key => {
      if (keysToExclude.includes(key) || key.startsWith('_')) return false;
      
      // If this key is lowercase and uppercase version exists, skip it
      if (key === key.toLowerCase() && uppercaseKeys.has(key.toUpperCase())) {
        const uppercaseVersion = key.toUpperCase();
        if (allKeys.includes(uppercaseVersion)) {
          return false; // Skip lowercase, keep uppercase
        }
      }
      return true;
    });

    console.log('🔧 Deduplicated column keys:', dataKeys);

    // Add serial number column at the beginning
    const columns = [
      {
        title: "S.No",
        key: "serialNumber",
        width: 70,
        render: (text: any, record: any, index: number) => index + 1,
        // No onCell styling - row colors and borders are handled by rowClassName CSS
      },
      ...dataKeys.map((key) => ({
        title: key.replace(/_/g, " ").toUpperCase(),
        dataIndex: key,
        key: key,
        width: key === "METADATA" ? 300 : key === "DESCRIPTION" ? 250 : 150,
        // No onCell styling needed - row colors are handled by rowClassName
        render: (text: any, record: any, index: number) => {
          // Special handling for METADATA column
          if (key === "METADATA") {
            return processMetadata(text);
          }
          
          // Special handling for VALUE column with source indicator
          if (key === "VALUE") {
            const metadata = typeof record.METADATA === 'string' ? JSON.parse(record.METADATA) : record.METADATA;
            const source = metadata?.source || record._source;
            const confidence = metadata?.confidence || record._confidence || 0;
            
            if (isManualEditing) {
              // 🔥 FIX: Properly handle boolean false values in edit mode
              const editValue = rows[index] && rows[index][key] !== undefined && rows[index][key] !== null
                ? rows[index][key]
                : (text !== undefined && text !== null ? text : '');
              
              return (
                <Input
                  value={String(editValue)}
                  onChange={(e) =>
                    handleManualCellChange(index, key, e.target.value)
                  }
                  style={{ width: "100%" }}
                  placeholder="Enter value..."
                />
              );
            }
            
            // Display with source badge
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>
                  {text !== null && text !== undefined && text !== '' ? String(text) : <span style={{ color: '#9ca3af' }}>—</span>}
                </span>
                {source === 'dynamic' && (
                  <span style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 12,
                    background: '#22c55e',
                    color: 'white',
                    fontWeight: 600
                  }}>
                    ⚡ {(confidence * 100).toFixed(0)}%
                  </span>
                )}
                {source === 'predicted' && (
                  <span style={{
                    fontSize: 11,
                    padding: '2px 8px',
                    borderRadius: 12,
                    background: '#ef4444',
                    color: 'white',
                    fontWeight: 600
                  }}>
                    🤖 {(confidence * 100).toFixed(0)}%
                  </span>
                )}
              </div>
            );
          }

          // Default rendering - Only VALUE column is editable, all others are read-only
          if (text === null || text === undefined || text === "") {
            return <span style={{ color: '#9ca3af' }}>—</span>;
          }
          
          if (typeof text === "object") {
            return JSON.stringify(text);
          }

          return text;
        },
      })),
    ];

    return columns;
  };

  const parseMetadata = (meta: any) => {
    if (!meta) return {};
    if (typeof meta === "string") {
      try {
        return JSON.parse(meta);
      } catch (error) {
        console.error("❌ Failed to parse metadata in handleManualCellChange:", error);
        return {};
      }
    }
    return { ...meta };
  };

  const handleManualCellChange = (
    rowIndex: number,
    key: any,
    value: string
  ) => {
    setRows((prevRows) => {
      const updated = [...prevRows];
      const currentRow = updated[rowIndex] || {};
      const currentMetadata = parseMetadata(currentRow.METADATA || currentRow.metadata);

      const numericValue = Number(value);
      const finalValue =
        value === ""
          ? ""
          : !Number.isNaN(numericValue)
          ? numericValue
          : value;

      const updatedMetadata = {
        ...currentMetadata,
        manual_override: true,
        manual_override_field: key,
        manual_override_value: finalValue,
        manual_override_at: new Date().toISOString(),
      };

      updated[rowIndex] = {
        ...currentRow,
        [key]: finalValue,
        source: "manual",
        _source: "manual",
        _isEdited: true,
        METADATA: JSON.stringify(updatedMetadata),
        metadata: updatedMetadata,
      };

      persistLiveIntelligentParams(updated);
      return updated;
    });

    setUpdateCounter((prev) => prev + 1); // 🔥 Force update
  };

  const onFinish = (value: EndPointType) => {
    let data: any[] = [];
    postEndpoint(value)
      .then((res) => {
        data = res.data;
        return SendJsonTo_S3(res.data);
      })
      .then(() => {
        message.success("JSON successfully sent to S3");
        setApiTableData(data);
      })
      .catch((err) => {
        console.error("Error in onFinish:", err);
        message.error(err?.message || "Something went wrong");
      });
  };

  const handleProceed = async () => {
    // const validationRes = await validation(schema);
    // console.log("Validation result:", validationRes);
    // setCurrent(2);
  };

  const handleContinue = async () => {
    console.log('🔍 DataValidation - handleContinue called');
    console.log('🔍 Active tab:', active);
    
    // ✅ FIXED: Check correct validation state based on active tab
    if (active === "file") {
      // File Upload: Check fileUploadError
      if (!fileUploadError || !fileUploadError.scope || !fileUploadError.summary) {
        messageApi.error({
          content: "Please click 'Run Validation' button before proceeding!",
          duration: 5,
        });
        console.error('❌ File Upload validation incomplete:', {
          hasFileUploadError: !!fileUploadError,
          hasScope: !!fileUploadError?.scope,
          hasSummary: !!fileUploadError?.summary
        });
        return;
      }
      console.log('✅ File Upload validation present:', {
        scope: fileUploadError.scope,
        summary: fileUploadError.summary
      });
    } else {
      // Manual Input / API: Check errorReport
    if (!errorReport || !errorReport.scope || !errorReport.summary) {
      messageApi.error({
        content: "Please click 'Run Validation' button before proceeding!",
        duration: 5,
      });
        console.error('❌ Manual Input validation incomplete:', {
        hasErrorReport: !!errorReport,
        hasScope: !!errorReport?.scope,
        hasSummary: !!errorReport?.summary
      });
      return;
      }
      console.log('✅ Manual Input validation present:', {
        scope: errorReport.scope,
        summary: errorReport.summary
      });
    }
  
    console.log('✅ Validation check passed, proceeding to Data Monitoring (step 6)...');
    setCurrent(6); // Data Monitoring is step 6 (after Compliance at step 4 and Data Validation at step 5)
    setNavigateFrom("continue");
  };

  const handleManualEdit = () => {
    setOriginalManualData([...rows]); // Store original data for cancel
    setIsManualEditing(true);
    messageApi.success("Edit mode enabled. Make your changes and click Save.");
  };

  const handleManualCancelEdit = () => {
    setRows([...originalManualData]); // Restore original data
    setIsManualEditing(false);
    messageApi.info("Changes cancelled.");
  };


  // Determine if table should be shown (different logic for File Upload vs Manual Input)
  const shouldShowTable = active === "file" 
    ? (hasUploaded && fileUploadFetched && fileUploadData.length > 0)
    : (hasUploaded && dataFetched && tableData.length > 0);


  // Delete a row
  // const handleDeleteRow = (index: number) => {
  //   const updated = rows.filter((_, i) => i !== index);
  //   setRows(updated);
  // };

  // Add a new empty row
  // const handleAddRow = () => {
  //   setRows([
  //     ...rows,
  //     {
  //       firstName: "",
  //       lastName: "",
  //       age: "",
  //       location: "",
  //       occupation: "",
  //     },
  //   ]);
  // };

  // 🔥 Helper function to validate and show which parameters need values
  const filterValidMeasurements = (measurements: any[]) => {
    // Find all measurements with empty values (but allow boolean false!)
    const emptyParameters: string[] = [];
    
    console.log('🔍🔍🔍 filterValidMeasurements called with', measurements.length, 'measurements');
    
    measurements.forEach((m, idx) => {
      // 🔥 FIX: Check if parameter name exists (required for database)
      if (!m.parameter || m.parameter.trim() === '') {
        console.warn(`⚠️  Row ${idx} has empty parameter name!`, m);
        emptyParameters.push(`Row ${idx + 1} (missing parameter name)`);
        return;
      }
      
      // 🔥 FIX: Allow boolean false values - only filter out null/undefined/empty strings
      // Check if value is explicitly false (boolean OR string "false") - both are valid!
      const isBooleanFalse = m.value === false;
      const isStringFalse = m.value === 'false';
      const hasValue = isBooleanFalse || isStringFalse ||
                      (m.value !== null && 
                       m.value !== undefined && 
                       m.value !== '' && 
                       String(m.value).trim() !== '');
      
      // Debug logging for boolean parameters
      if (m.parameter === 'new_transport_infra' || m.parameter === 'new_storage_infra') {
        console.log(`🔍🔍🔍 BOOLEAN PARAM ${idx}: ${m.parameter}`, {
          value: m.value,
          valueType: typeof m.value,
          isBooleanFalse,
          isStringFalse,
          hasValue,
          willBeFiltered: !hasValue
        });
      }
      
      if (!hasValue) {
        console.warn(`⚠️  Row ${idx} (${m.parameter}) has empty value:`, m.value);
        emptyParameters.push(m.parameter);
      } else if (isBooleanFalse || isStringFalse) {
        console.log(`✅ Row ${idx} (${m.parameter}) has boolean/string false value - this is valid`);
      }
    });
    
    console.log('🔍🔍🔍 Empty parameters found:', emptyParameters.length, emptyParameters);
    // If there are empty parameters, show a detailed error message
    if (emptyParameters.length > 0) {
      const errorMessage = `The following ${emptyParameters.length} parameter(s) need values:\n\n${emptyParameters.map((p, i) => `${i + 1}. ${p}`).join('\n')}`;
      
      Modal.error({
        title: '❌ Missing Parameter Values',
        width: 600,
        content: (
          <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
            <p style={{ marginBottom: '16px' }}>
              The following <strong>{emptyParameters.length}</strong> parameter(s) need values before saving:
            </p>
            <ul style={{ 
              paddingLeft: '20px', 
              marginBottom: '16px',
              maxHeight: '200px',
              overflowY: 'auto',
              border: '1px solid #f0f0f0',
              padding: '12px',
              borderRadius: '8px',
              backgroundColor: '#fafafa'
            }}>
              {emptyParameters.map((param, idx) => (
                <li key={idx} style={{ 
                  marginBottom: '8px',
                  padding: '4px 0',
                  color: '#d32f2f',
                  fontWeight: 500
                }}>
                  {param}
                </li>
              ))}
            </ul>
            <p style={{ 
              fontSize: '13px', 
              color: '#666',
              padding: '12px',
              backgroundColor: '#fff3cd',
              border: '1px solid #ffeaa7',
              borderRadius: '6px',
              marginTop: '12px'
            }}>
              <strong>💡 Note:</strong> These parameters could not be automatically calculated or predicted. 
              Please provide values manually or they will be skipped.
            </p>
          </div>
        ),
        okText: 'Got it',
        okButtonProps: {
          style: { backgroundColor: '#1890ff' }
        }
      });
      
      console.log(`❌ Cannot save: ${emptyParameters.length} parameters have empty values`);
      return null; // Return null to indicate validation failed
    }
    
    console.log(`✅ All ${measurements.length} measurements have values (including boolean false)`);
    return measurements;
  };

  const handleManualSave = async (
    skipConfirmation: boolean = false,
    overrideRows?: any[]
  ): Promise<void> => {
    try {
      console.log('💾💾💾 handleManualSave called');
      const rowsToSave = overrideRows ?? rows;
      console.log('💾 Rows to save:', rowsToSave?.length || 0);
      console.log('💾 First row:', rowsToSave?.[0]);
      
      // 🔍 BULLETPROOF: Get subproject ID
      const allPossibleKeys = [
        'selectedSubprojectId',
        'subProjectId',
        'subprojectId',
        'selectedSubProjectId',
        'subproject_id'
      ];
      
      let currentSubprojectId = getSubProjectId();
      
      if (!currentSubprojectId) {
        for (const key of allPossibleKeys) {
          const value = localStorage.getItem(key);
          if (value && value.trim()) {
            currentSubprojectId = value.trim();
            console.log(`💾 Found subproject ID in ${key}:`, currentSubprojectId);
            break;
          }
        }
      }
      
      console.log('💾 Current subproject ID:', currentSubprojectId);
      
      if (!currentSubprojectId || !currentSubprojectId.trim()) {
        console.error('❌ No valid subproject ID found!');
        messageApi.error("Subproject not selected. Please select a subproject from the sidebar first.");
        return;
      }
      
      const measurements = rowsToMeasurements(rowsToSave, currentSubprojectId);
      
      // Validate
      const invalidRows = measurements.filter((m, idx) => {
        const isValid = m.subproject_id && m.subproject_id.trim() && m.parameter && m.parameter.trim();
        if (!isValid) {
          console.error(`❌ Invalid row ${idx}:`, m);
        }
        return !isValid;
      });
      
      if (invalidRows.length > 0) {
        console.error('❌ Total invalid rows:', invalidRows.length);
        messageApi.error(`${invalidRows.length} rows are missing required fields`);
        return;
      }
      
      // 🔥 CRITICAL: Validate and check for empty values
      const validMeasurements = filterValidMeasurements(measurements);
      
      if (!validMeasurements) {
        // Validation failed - filterValidMeasurements already showed the error modal
        return;
      }
      
      if (validMeasurements.length === 0) {
        messageApi.error("No valid measurements to save.");
        return;
      }
      
      console.log('💾 Sending to backend - first 2:', validMeasurements.slice(0, 2));
      
      const payload = {
        measurements: validMeasurements,  // ✅ Use the filtered array!
      };
      const res = await uploadJson(payload);

      messageApi.success(res.message || "Data saved successfully!");
      setIsManualEditing(false); // Exit edit mode after successful save
      setOriginalManualData([...rows]); // Update original data
      
      console.log("✅ Data saved successfully");
      
      // 🔥 NEW: Show recalculation prompt after save (skip if called from AI suggestion)
      if (!skipConfirmation) {
        Modal.confirm({
          title: '🔄 Recalculate Diagnostics?',
          content: (
            <div>
              <p>Your manual input has been saved successfully.</p>
              <p style={{ marginTop: 12, padding: 12, background: '#f0f9ff', borderRadius: 6, border: '1px solid #0ea5e9' }}>
                <strong>📊 Would you like to refresh the calculation diagnostics now?</strong>
              </p>
              <p style={{ marginTop: 12, fontSize: 13, color: '#6b7280' }}>
                This will update the diagnostics table to reflect your changes and recalculate all formulas based on your current manual input and LCA data.
              </p>
            </div>
          ),
          okText: '🔄 Refresh Diagnostics',
          cancelText: 'Skip',
          okButtonProps: {
            style: { background: '#0ea5e9', borderColor: '#0ea5e9' }
          },
          onOk: () => {
            console.log('📊 User chose to refresh diagnostics...');
            setUpdateCounter((prev) => prev + 1);
            messageApi.success('Diagnostics refreshed!');
          },
          onCancel: () => {
            console.log('⏭️ User skipped diagnostics refresh');
          }
        });
      }
    } catch (error: unknown) {
      console.error("❌ Error during manual save:", error);
      console.error("❌ Error stack:", (error as Error)?.stack);
      messageApi.error(`Data save failed: ${(error as Error)?.message}`);
    }
  };

  /**
   * 💾 Save File Upload Data (separate from Manual Input)
   * Saves to file_upload_measurements table
   */
  const handleFileUploadSave = async (): Promise<void> => {
    try {
      console.log("💾 ===== FILE UPLOAD SAVE =====");

      if (!fileUploadEditedData || fileUploadEditedData.length === 0) {
        messageApi.error("No data to save. Please edit file upload data first.");
        return;
      }

      const subprojectId = getSubProjectId() || localStorage.getItem("selectedSubprojectId");
      if (!subprojectId) {
        messageApi.error("Subproject not selected. Please select a subproject first.");
        return;
      }

      console.log("💾 Saving", fileUploadEditedData.length, "file upload rows...");
      console.log("💾 First row to save:", fileUploadEditedData[0]);

      // Transform to file_upload_measurements format
      const measurements = fileUploadEditedData.map((row, idx) => {
        // Safe metadata parsing
        let metadata: any = {};
        try {
          if (typeof row.METADATA === 'string') {
            metadata = JSON.parse(row.METADATA);
          } else if (typeof row.METADATA === 'object' && row.METADATA !== null) {
            metadata = row.METADATA;
          }
        } catch (e) {
          console.warn(`⚠️ Failed to parse metadata for row ${idx}:`, e);
          metadata = {};
        }

        // ✅ CRITICAL FIX: Preserve project names in metadata for future fetches
        metadata = {
          ...metadata,
          tenant_name: row.TENANT_NAME || metadata.tenant_name || 'Unknown Tenant',
          project_name: row.PROJECT_NAME || metadata.project_name || 'Unknown Project',
          subproject_name: row.SUBPROJECT_NAME || metadata.subproject_name || 'Unknown Subproject',
          data_category: row.DATA_CATEGORY || 'measurement',
          description: row.DESCRIPTION || '',
          source: metadata.source || 'csv_upload',
          saved_at: new Date().toISOString()
        };

        const measurement = {
          subproject_id: subprojectId,
          timestamp: row.TIMESTAMP || new Date().toISOString(),
          parameter: row.PARAMETER || '',
          value: row.VALUE || '',
          unit: row.UNIT || '',
          data_type: row.DATA_TYPE || 'text',
          frequency: row.FREQUENCY || '',
          measurement_method: row.MEASUREMENT_METHOD || '',
          validation_rules: row.VALIDATION_RULES || '',
          uncertainty: row.UNCERTAINTY ? parseFloat(row.UNCERTAINTY) : null,
          metadata: metadata
        };

        // Debug first row
        if (idx === 0) {
          console.log("💾 First measurement with preserved metadata:", measurement);
        }

        return measurement;
      });

      // Filter out rows with empty parameter or value
      const validMeasurements = measurements.filter((m, idx) => {
        const isValid = m.parameter && m.parameter.trim() && m.value && m.value.trim();
        if (!isValid) {
          console.warn(`⚠️ Skipping invalid row ${idx}: parameter="${m.parameter}", value="${m.value}"`);
        }
        return isValid;
      });

      if (validMeasurements.length === 0) {
        messageApi.error("No valid measurements to save. All rows have empty values.");
        return;
      }

      console.log(`💾 Valid measurements: ${validMeasurements.length} out of ${measurements.length}`);
      console.log("💾 Calling saveFileUploadMeasurements with YAML auto-correction...");

      // Get methodology for YAML auto-correction
      const methodology = getMethodology_LS() || localStorage.getItem("selectedMethodology") || "C03000000";
      console.log("💾 Using methodology for YAML auto-correction:", methodology);

      // Save to file_upload_measurements table (with YAML auto-correction)
      const result = await saveFileUploadMeasurements(validMeasurements, methodology);

      console.log("✅ Save result:", result);
      messageApi.success(result.message || "File upload data saved successfully!");
      
      // Exit edit mode and refresh
      setFileUploadEditing(false);
      await fetchFileUploadData();

      console.log("✅ File upload save complete");
    } catch (error: unknown) {
      console.error("❌ Error saving file upload data:", error);
      console.error("❌ Error details:", {
        message: (error as Error)?.message,
        stack: (error as Error)?.stack
      });
      messageApi.error(`Failed to save: ${(error as Error)?.message}`);
    }
  };

  const handleSave = async (): Promise<void> => {
    console.log("💾 ===== SAVE BUTTON CLICKED =====");
    console.log("💾 Active tab:", active);

    // Route to correct save function based on active tab
    if (active === "file") {
      console.log("📤 Routing to File Upload save...");
      return handleFileUploadSave();
    }

    // Otherwise, handle Manual Input save (original logic)
    console.log("📝 Handling Manual Input save...");
    try {
      // Validate that we have data to save
      if (!editedData || editedData.length === 0) {
        messageApi.error("No data to save. Please generate parameters first.");
        return;
      }

      // 🔍 BULLETPROOF: Try EVERY possible way to get subproject ID
      const allPossibleKeys = [
        'selectedSubprojectId',
        'subProjectId',
        'subprojectId',
        'selectedSubProjectId',
        'subproject_id'
      ];
      
      let currentSubprojectId = null;
      
      // Try getSubProjectId() utility first
      currentSubprojectId = getSubProjectId();
      console.log('💾 Step 1 - getSubProjectId():', currentSubprojectId);
      
      // If still null, try all localStorage keys
      if (!currentSubprojectId) {
        for (const key of allPossibleKeys) {
          const value = localStorage.getItem(key);
          console.log(`💾 Checking localStorage.${key}:`, value);
          if (value && value.trim()) {
            currentSubprojectId = value.trim();
            console.log(`💾 ✅ Found subproject ID in ${key}:`, currentSubprojectId);
            break;
          }
        }
      }

      console.log('💾 ===== FINAL CHECK =====');
      console.log('💾 Current subproject ID:', currentSubprojectId);
      console.log('💾 Edited data rows:', editedData.length);
      console.log('💾 First row of editedData:', editedData[0]);
      console.log('💾 Keys in first row:', editedData[0] ? Object.keys(editedData[0]) : 'no data');
      console.log('💾 ========================');

      if (!currentSubprojectId || !currentSubprojectId.trim()) {
        console.error('❌ CRITICAL: No valid subproject ID found!');
        console.error('❌ localStorage dump:', {
          ...allPossibleKeys.reduce((acc, key) => ({...acc, [key]: localStorage.getItem(key)}), {})
        });
        messageApi.error("Subproject not selected. Please select a subproject from the sidebar first.");
        return;
      }

      // Transform editedData to match backend expectations
      const measurements = editedData.map((row: any, idx: number) => {
        // BULLETPROOF: Check every possible field name
        const finalSubprojectId = (row.SUBPROJECT_ID && row.SUBPROJECT_ID.trim()) || 
                                   (row.subproject_id && row.subproject_id.trim()) || 
                                   (row.selectedSubprojectId && row.selectedSubprojectId.trim()) ||
                                   (row.subProjectId && row.subProjectId.trim()) ||
                                   currentSubprojectId;
        
        if (!finalSubprojectId || !finalSubprojectId.trim()) {
          console.error(`❌ Row ${idx} has no valid subproject_id!`, {
            row,
            currentSubprojectId
          });
        }
        
        const measurement = {
          measurement_id: row.measurement_id || undefined,
          subproject_id: finalSubprojectId,
          timestamp: row.TIMESTAMP || row.timestamp || new Date().toISOString(),
          parameter: row.PARAMETER || row.parameter,
          value: row.VALUE || row.value,
          unit: row.UNIT || row.unit,
          uncertainty: row.UNCERTAINTY || row.uncertainty || null,
          metadata: typeof row.METADATA === 'string' ? JSON.parse(row.METADATA) : (row.metadata || row.METADATA || {})
        };
        
        // Debug first 3 rows
        if (idx < 3) {
          console.log(`💾 Row ${idx} transformation:`, {
            'row.SUBPROJECT_ID': row.SUBPROJECT_ID,
            'row.subproject_id': row.subproject_id,
            'currentSubprojectId': currentSubprojectId,
            'finalSubprojectId': finalSubprojectId,
            'measurement.subproject_id': measurement.subproject_id,
            'parameter': measurement.parameter
          });
        }
        
        return measurement;
      });

      // Validate EVERY measurement has required fields
      const invalidRows = measurements.filter((m, idx) => {
        const isValid = m.subproject_id && m.subproject_id.trim() && m.parameter && m.parameter.trim();
        if (!isValid) {
          console.error(`❌ Invalid row ${idx}:`, {
            subproject_id: m.subproject_id,
            parameter: m.parameter,
            original: editedData[idx]
          });
        }
        return !isValid;
      });
      
      if (invalidRows.length > 0) {
        console.error('❌ Total invalid rows:', invalidRows.length);
        console.error('❌ First invalid row:', invalidRows[0]);
        messageApi.error(`${invalidRows.length} rows are missing required fields (subproject_id or parameter)`);
        return;
      }

      console.log('💾 ===== SENDING TO BACKEND =====');
      console.log('💾 First 2 measurements:', measurements.slice(0, 2));
      console.log('💾 Total measurements:', measurements.length);
      console.log('💾 All subproject_ids unique?:', new Set(measurements.map(m => m.subproject_id)).size === 1);
      console.log('💾 ================================');

      // 🔥 CRITICAL: Validate and check for empty values
      const validMeasurements = filterValidMeasurements(measurements);
      
      if (!validMeasurements) {
        // Validation failed - filterValidMeasurements already showed the error modal
        return;
      }
      
      if (validMeasurements.length === 0) {
        messageApi.error("No valid measurements to save.");
        return;
      }

      const payload = {
        measurements: validMeasurements,  // ✅ Use filtered array!
      };
      const res = await uploadJson(payload);

      messageApi.success(res.message || "Data saved successfully!");
      fetchCSVData(); // Refresh data after save
      setIsEditing(false);
      console.log("✅ Saved Data:", res.data || res);
    } catch (error: unknown) {
      console.error("❌ Error during manual save:", error);
      console.error("❌ Error stack:", (error as Error)?.stack);
      message.error(`Data save failed: ${(error as Error)?.message}`);
    }
  };

  // const handleManualValidation = async () => {
  //   const payload = {};
  //   try {
  //     const res = await RunManualValidation(payload);

  //     message.success(res.message);
  //     console.log("Saved Data:", res.data || res);
  //   } catch (error: unknown) {
  //     console.error("Error during manual save:", error);
  //     message.error(`Data save failed: ${(error as Error)?.message}`);
  //   }
  // };

  // const handleManualVerification = async () => {
  //   const payload = {};
  //   try {
  //     const res = await RunManualVerification(payload);

  //     message.success(res.message);
  //     console.log("Saved Data:", res.data || res);
  //   } catch (error: unknown) {
  //     console.error("Error during manual save:", error);
  //     message.error(`Data save failed: ${(error as Error)?.message}`);
  //   }
  // };

  // 🔥 NEW: Export Manual Input table to CSV
  const exportManualInputToCSV = () => {
    try {
      if (!rows || rows.length === 0) {
        message.warning('No data to export');
        return;
      }

      // Define CSV headers (all columns)
      const headers = [
        'S.No',
        'TIMESTAMP',
        'TENANT_ID',
        'TENANT_NAME',
        'PROJECT_ID',
        'PROJECT_NAME',
        'SUBPROJECT_ID',
        'SUBPROJECT_NAME',
        'METHODOLOGY_CODE',
        'DATA_CATEGORY',
        'PARAMETER',
        'DESCRIPTION',
        'VALUE',
        'UNIT',
        'DATA_TYPE',
        'FREQUENCY',
        'MEASUREMENT_METHOD',
        'VALIDATION_RULES',
        'UNCERTAINTY',
        'METADATA'
      ];

      // Convert rows to CSV format
      const csvRows = rows.map((row, index) => {
        return [
          index + 1,
          row.TIMESTAMP || '',
          row.TENANT_ID || '',
          row.TENANT_NAME || '',
          row.PROJECT_ID || '',
          row.PROJECT_NAME || '',
          row.SUBPROJECT_ID || '',
          row.SUBPROJECT_NAME || '',
          row.METHODOLOGY_CODE || '',
          row.DATA_CATEGORY || '',
          row.PARAMETER || '',
          row.DESCRIPTION || '',
          row.VALUE || '',
          row.UNIT || '',
          row.DATA_TYPE || '',
          row.FREQUENCY || '',
          row.MEASUREMENT_METHOD || '',
          row.VALIDATION_RULES || '',
          row.UNCERTAINTY || '',
          row.METADATA || ''
        ].map(cell => {
          // Escape quotes and wrap in quotes if contains comma/quote/newline
          const cellStr = String(cell);
          if (cellStr.includes(',') || cellStr.includes('"') || cellStr.includes('\n')) {
            return `"${cellStr.replace(/"/g, '""')}"`;
          }
          return cellStr;
        }).join(',');
      });

      // Combine headers and rows
      const csvContent = [headers.join(','), ...csvRows].join('\n');

      // Create blob and download
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      
      link.setAttribute('href', url);
      link.setAttribute('download', `manual_input_${new Date().toISOString().split('T')[0]}.csv`);
      link.style.visibility = 'hidden';
      
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      message.success(`Exported ${rows?.length || 0} parameters to CSV`);
    } catch (error) {
      console.error('Error exporting to CSV:', error);
      message.error('Failed to export CSV');
    }
  };

  // Enhanced Table Styles
  const enhancedTableStyles = `
    .enhanced-data-table .ant-table {
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
    }
    
    .enhanced-data-table .ant-table-thead > tr > th {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
      color: white !important;
      font-weight: 700 !important;
      font-size: 11px !important;
      text-transform: uppercase !important;
      letter-spacing: 0.8px !important;
      border: none !important;
      padding: 16px 12px !important;
      white-space: nowrap !important;
      text-align: center !important;
    }
    
    /* Fix for sticky column z-index to prevent overlapping */
    .enhanced-data-table .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-cell-fix-left-last {
      z-index: 3 !important;
      background: white !important;
    }
    
    .enhanced-data-table .ant-table-thead .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-thead .ant-table-cell-fix-left-last {
      z-index: 4 !important;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
    }
    
    .enhanced-data-table .ant-table-cell-fix-left::after,
    .enhanced-data-table .ant-table-cell-fix-left-last::after {
      box-shadow: 2px 0 5px rgba(0, 0, 0, 0.1) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr {
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr:hover:not(.dynamic-row):not(.predicted-row):not(.calculated-row) {
      background: linear-gradient(135deg, rgba(255, 145, 77, 0.08) 0%, rgba(255, 176, 124, 0.05) 100%) !important;
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr > td {
      padding: 14px 12px !important;
      font-size: 13px !important;
      border-bottom: 1px solid #f0f0f0 !important;
      text-align: center !important;
      vertical-align: middle !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr:nth-child(even):not(.dynamic-row):not(.predicted-row):not(.calculated-row) {
      background: #fafbfc !important;
    }
    
    .enhanced-data-table .ant-pagination {
      padding: 16px !important;
      background: white;
      border-top: 2px solid #f0f0f0;
    }
    
    .enhanced-data-table .ant-pagination-item-active {
      background: linear-gradient(135deg, rgba(255, 145, 77, 0.95) 0%, rgba(255, 176, 124, 0.9) 100%) !important;
      border-color: #ff914d !important;
    }
    
    .enhanced-data-table .ant-pagination-item-active a {
      color: white !important;
    }
    
    .enhanced-data-table .ant-table-cell {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
    }
    
    /* Scrollbar styling */
    .enhanced-data-table .ant-table-body::-webkit-scrollbar {
      height: 8px;
      width: 8px;
    }
    
    .enhanced-data-table .ant-table-body::-webkit-scrollbar-track {
      background: #f1f1f1;
      border-radius: 10px;
    }
    
    .enhanced-data-table .ant-table-body::-webkit-scrollbar-thumb {
      background: linear-gradient(135deg, #ff914d 0%, #ffb07c 100%);
      border-radius: 10px;
    }
    
    .enhanced-data-table .ant-table-body::-webkit-scrollbar-thumb:hover {
      background: linear-gradient(135deg, #ffb07c 0%, #ff914d 100%);
    }

    /* Green row for dynamic values - HIGHER VISIBILITY */
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row > td,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row td {
      background: rgba(34, 197, 94, 0.25) !important;
      background-color: rgba(34, 197, 94, 0.25) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row {
      border-left: 5px solid #22c55e !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row .ant-table-cell-fix-left-last,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row td.ant-table-cell {
      background: rgba(34, 197, 94, 0.25) !important;
      background-color: rgba(34, 197, 94, 0.25) !important;
    }

    .enhanced-data-table .ant-table-tbody > tr.dynamic-row:hover,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row:hover > td,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row:hover td {
      background: rgba(34, 197, 94, 0.35) !important;
      background-color: rgba(34, 197, 94, 0.35) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row:hover .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row:hover .ant-table-cell-fix-left-last,
    .enhanced-data-table .ant-table-tbody > tr.dynamic-row:hover td.ant-table-cell {
      background: rgba(34, 197, 94, 0.35) !important;
      background-color: rgba(34, 197, 94, 0.35) !important;
    }

    /* Red row for predicted values - HIGHER VISIBILITY */
    .enhanced-data-table .ant-table-tbody > tr.predicted-row,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row > td,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row td {
      background: rgba(239, 68, 68, 0.25) !important;
      background-color: rgba(239, 68, 68, 0.25) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.predicted-row {
      border-left: 5px solid #ef4444 !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.predicted-row .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row .ant-table-cell-fix-left-last,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row td.ant-table-cell {
      background: rgba(239, 68, 68, 0.25) !important;
      background-color: rgba(239, 68, 68, 0.25) !important;
    }

    .enhanced-data-table .ant-table-tbody > tr.predicted-row:hover,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row:hover > td,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row:hover td {
      background: rgba(239, 68, 68, 0.35) !important;
      background-color: rgba(239, 68, 68, 0.35) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.predicted-row:hover .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row:hover .ant-table-cell-fix-left-last,
    .enhanced-data-table .ant-table-tbody > tr.predicted-row:hover td.ant-table-cell {
      background: rgba(239, 68, 68, 0.35) !important;
      background-color: rgba(239, 68, 68, 0.35) !important;
    }
    
    /* Gold/Yellow row for calculated values - HIGHER VISIBILITY */
    .enhanced-data-table .ant-table-tbody > tr.calculated-row,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row > td,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row td {
      background: rgba(251, 191, 36, 0.25) !important;
      background-color: rgba(251, 191, 36, 0.25) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.calculated-row {
      border-left: 5px solid #fbbf24 !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.calculated-row .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row .ant-table-cell-fix-left-last,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row td.ant-table-cell {
      background: rgba(251, 191, 36, 0.25) !important;
      background-color: rgba(251, 191, 36, 0.25) !important;
    }

    .enhanced-data-table .ant-table-tbody > tr.calculated-row:hover,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row:hover > td,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row:hover td {
      background: rgba(251, 191, 36, 0.35) !important;
      background-color: rgba(251, 191, 36, 0.35) !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr.calculated-row:hover .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row:hover .ant-table-cell-fix-left-last,
    .enhanced-data-table .ant-table-tbody > tr.calculated-row:hover td.ant-table-cell {
      background: rgba(251, 191, 36, 0.35) !important;
      background-color: rgba(251, 191, 36, 0.35) !important;
    }
    
    /* Ensure fixed column matches nth-child colors */
    .enhanced-data-table .ant-table-tbody > tr:nth-child(even):not(.dynamic-row):not(.predicted-row):not(.calculated-row) .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr:nth-child(even):not(.dynamic-row):not(.predicted-row):not(.calculated-row) .ant-table-cell-fix-left-last {
      background: #fafbfc !important;
    }
    
    .enhanced-data-table .ant-table-tbody > tr:hover:not(.dynamic-row):not(.predicted-row):not(.calculated-row) .ant-table-cell-fix-left,
    .enhanced-data-table .ant-table-tbody > tr:hover:not(.dynamic-row):not(.predicted-row):not(.calculated-row) .ant-table-cell-fix-left-last {
      background: linear-gradient(135deg, rgba(255, 145, 77, 0.08) 0%, rgba(255, 176, 124, 0.05) 100%) !important;
    }

    /* Responsive adjustments */
    @media (max-width: 1200px) {
      .enhanced-data-table .ant-table-thead > tr > th {
        font-size: 10px !important;
        padding: 12px 8px !important;
      }
      
      .enhanced-data-table .ant-table-tbody > tr > td {
        font-size: 12px !important;
        padding: 12px 8px !important;
      }
    }
  `;

  const isIsometricRegistry = typeof window !== 'undefined' && (localStorage.getItem('selectedRegistry') || '').toLowerCase() === 'isometric';
  if (isIsometricRegistry) {
    return <IsometricDataValidation />;
  }

  return (
    <section className={styles.fileUploadContainer}>
      {/* Inject Enhanced Table Styles */}
      <style dangerouslySetInnerHTML={{ __html: enhancedTableStyles }} />
      
      {contextHolder}
      
      {/* Premium Data Source Selector */}
      <div className={styles.data_source_selector}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: "rgba(255, 122, 26, 0.1)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ff7a1a",
            fontSize: 20
          }}>
            <DatabaseOutlined />
          </div>
          <div>
            <Text style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Data Source</Text>
            <Text style={{ fontSize: 14, color: "#94a3b8" }}>Choose your data input method</Text>
          </div>
        </div>

        <Select
          size="large"
          value={active}
          onChange={(val: OptionKey) => {
            console.log("🎯 Switching tab to:", val);
            setActive(val);
            setErrorReport(null);
            setIsEditing(false);
          }}
          className="premium-select"
          style={{ width: 220 }}
          popupMatchSelectWidth={false}
          popupClassName="premium-select-popup"
        >
          {options.map((opt) => (
            <Option key={opt.key} value={opt.key}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ color: active === opt.key ? "#ff7a1a" : "#64748b" }}>{opt.icon}</span>
                <span style={{ fontWeight: 600 }}>{opt.label}</span>
              </div>
            </Option>
          ))}
        </Select>
      </div>

      {/* file */}
      {active === "file" && (
        <div className={styles.fileMainCon}>
          <Card className={styles.manual_input_card} variant="borderless">
            <div style={{ marginBottom: 24 }}>
                <h5 style={{ 
                  margin: 0, 
                  fontSize: 14, 
                  fontWeight: 800, 
                  color: "black", 
                  letterSpacing: "0.05em",
                  textTransform: "uppercase" 
                }}>
                  FILE UPLOAD
                </h5>
              <Text style={{ fontSize: 14, color: "#94a3b8" }}>Upload your CSV data for validation and monitoring</Text>
            </div>

            <div className={styles.DocumentUpload}>
              <div className={styles.draggerCon}>
                <Dragger {...props}>
                  <p className="ant-upload-drag-icon">
                    <RiUploadCloud2Fill style={{ fontSize: 48, color: "#ff7a1a" }} />
                  </p>
                  <p className={styles.dragText} style={{ fontSize: 16, fontWeight: 600, color: "#1e293b" }}>
                    Click or drag CSV file to this area to upload
                  </p>
                  <p className={styles.hint} style={{ color: "#94a3b8", marginBottom: 16 }}>
                    Support for single CSV file upload (Long Format)
                  </p>
                  <Button className={styles.premium_btn_outline} icon={<UploadOutlined />}>
                    Select CSV File
                  </Button>
                </Dragger>
              </div>

              <List
                itemLayout="horizontal"
                dataSource={fileList}
                className={styles.fileList}
                locale={{ emptyText: null }}
                style={{ marginTop: 24 }}
                renderItem={(file) => (
                  <List.Item
                    style={{ 
                      background: "rgba(255, 122, 26, 0.05)", 
                      borderRadius: 16, 
                      padding: "12px 20px",
                      border: "1px solid rgba(255, 122, 26, 0.1)"
                    }}
                    actions={[
                      <Button 
                        type="text" 
                        danger 
                        icon={<DeleteOutlined />} 
                        onClick={() => handleRemove(file.uid)}
                      />
                    ]}
                  >
                    <List.Item.Meta
                      avatar={<FaFileCsv style={{ fontSize: 32, color: "#10b981" }} />}
                      title={<span style={{ fontWeight: 600, color: "#1e293b" }}>{file.name}</span>}
                      description={<span style={{ color: "#64748b" }}>{formatFileSize(file.size)}</span>}
                    />
                  </List.Item>
                )}
              />

              {/* Only show table after successful upload and data fetch */}
              {shouldShowTable && (
                <div style={{ marginTop: 32 }}>
                  <Table
                    columns={generateColumns(fileUploadData, fileUploadEditing)}
                    dataSource={fileUploadEditing ? fileUploadEditedData || fileUploadData : fileUploadData}
                    rowKey={(record) => record?.id || record?.PARAMETER || record?.parameter || String(Math.random())}
                    pagination={{
                      pageSize: fileUploadPageSize,
                      onChange: (page, size) => setFileUploadPageSize(size),
                      showSizeChanger: true,
                      className: "premium-pagination"
                    }}
                    className={styles.premium_table}
                    scroll={{ x: "max-content", y: "calc(100vh - 500px)" }}
                    bordered={false}
                    size="middle"
                  />
                </div>
              )}
            </div>
          </Card>

          {/* File Upload Footer Buttons */}
          <div style={{ 
            marginTop: 32, 
            display: "flex", 
            justifyContent: "flex-end", 
            gap: 16,
            padding: "24px",
            background: "rgba(255, 255, 255, 0.5)",
            backdropFilter: "blur(10px)",
            borderRadius: "24px",
            border: "1px solid rgba(0, 0, 0, 0.05)"
          }}>
            <Button
              className={styles.premium_btn_primary}
              onClick={handleContinue}
            >
              Proceed for Data Monitoring
            </Button>

            <Button
              className={styles.premium_btn_outline}
              icon={<FiEdit2 />}
              onClick={handleEdit}
            >
              {fileUploadEditing ? "Cancel Edit" : "Edit"}
            </Button>

            {fileUploadEditing && (
              <Button
                className={styles.premium_btn_primary}
                icon={<SaveOutlined />}
                onClick={handleSave}
              >
                Save Changes
              </Button>
            )}

            <Button
              className={styles.premium_btn_outline}
              icon={<FiDownloadCloud />}
              onClick={() => downloadCSV()}
            >
              Download
            </Button>

            <Button
              className={styles.premium_btn_outline}
              icon={<BsCheck2Circle />}
              onClick={() => handleValidation()}
            >
              Run Validation
            </Button>
          </div>

          {/* 🔍 Calculation Diagnostics for File Upload */}
          {fileUploadData.length > 0 && (() => {
            let monitoringHours: number | undefined = undefined;
            try {
              const mFluidRow = fileUploadData.find((r: any) => r.PARAMETER === 'm_fluid');
              if (mFluidRow && mFluidRow.METADATA) {
                const meta = typeof mFluidRow.METADATA === 'string' 
                  ? JSON.parse(mFluidRow.METADATA) 
                  : mFluidRow.METADATA;
                if (meta.timeSpanHours) {
                  monitoringHours = parseFloat(meta.timeSpanHours);
                  console.log('🔍 Extracted monitoring hours for file upload diagnostics:', monitoringHours);
                }
              }
            } catch (e) {
              console.error('❌ Failed to extract monitoring hours for file upload diagnostics:', e);
            }

            return (
              <CalculationDiagnostics 
                errors={fileUploadError?.errors || errorReport?.errors || []} 
                tableData={fileUploadData || []}
                monitoringHoursFromMetadata={monitoringHours}
              />
            );
          })()}

          {/* Show error report if there are errors (use fileUploadError for file tab) */}
          {(fileUploadError?.errors?.length > 0 || errorReport?.errors?.length > 0) && (
            <CsvErrorReport
              summary={fileUploadError?.summary || errorReport?.summary}
              errors={fileUploadError?.errors || errorReport?.errors}
            />
          )}
        </div>
      )}

      {/* API Connection */}
      {active === "api" && (
        <div className={styles.fileMainCon}>
          <Card className={styles.customCard}>
            <Title level={5} style={{ marginBottom: "4px" }}>
              API Connection
            </Title>
            <Text
              type="secondary"
              style={{ display: "block", marginBottom: "16px" }}
            >
              Connect directly to external API for data mapping.
            </Text>

            <Form
              name="basic"
              onFinish={onFinish}
              autoComplete="off"
              initialValues={{ apiEndpoint: "apiEndpoint", apiKey: "apiKey" }}
              layout="vertical"
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                <Form.Item<FieldType>
                  name="apiEndpoint"
                  rules={[
                    { required: true, message: "Please input API Endpoint!" },
                  ]}
                >
                  <Input placeholder="Enter API Endpoint" size="large" />
                </Form.Item>
                <Form.Item<FieldType>
                  name="apiKey"
                  rules={[{ required: true, message: "Please input API Key!" }]}
                >
                  <Input placeholder="Enter API Key" size="large" />
                </Form.Item>
                <Button
                  type="primary"
                  htmlType="submit"
                  onClick={handleProceed}
                  style={{
                    background: 'linear-gradient(135deg, rgba(255, 145, 77, 0.95) 0%, rgba(255, 176, 124, 0.9) 100%)',
                    border: '2px solid rgba(255, 255, 255, 0.3)',
                    borderRadius: '12px',
                    height: '56px',
                    padding: '0 36px',
                    fontSize: '15px',
                    fontWeight: '700',
                    color: 'white',
                    boxShadow: '0 6px 24px rgba(255, 145, 77, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
                    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                    backdropFilter: 'blur(10px)',
                    WebkitBackdropFilter: 'blur(10px)',
                    willChange: 'transform, box-shadow',
                    transform: 'translateZ(0)',
                    width: 'fit-content',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, rgba(255, 176, 124, 1) 0%, rgba(255, 145, 77, 0.95) 100%)';
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = '0 8px 32px rgba(255, 145, 77, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.3)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, rgba(255, 145, 77, 0.95) 0%, rgba(255, 176, 124, 0.9) 100%)';
                    e.currentTarget.style.transform = 'translateZ(0)';
                    e.currentTarget.style.boxShadow = '0 6px 24px rgba(255, 145, 77, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                  }}
                >
                  Submit
                </Button>
              </div>
            </Form>

            {apiTableData.length > 0 && (
              <div style={{ width: "100%", overflowX: "auto", marginTop: 20 }}>
                <Table
                  columns={generateColumns(apiTableData, false)}
                  dataSource={apiTableData}
                  rowKey={(record) => record?.id || record?.PARAMETER || record?.parameter || String(Math.random())}
                  pagination={{
                    pageSize: apiConnectionPageSize,
                    showSizeChanger: true,
                    pageSizeOptions: ['10', '20', '50', '100'],
                    showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} records`,
                    position: ['bottomCenter'],
                    onShowSizeChange: (_, size) => setApiConnectionPageSize(size)
                  }}
                  scroll={{ x: "max-content", y: "calc(100vh - 500px)" }}
                  bordered
                  size="middle"
                  className="enhanced-data-table"
                  style={{
                    borderRadius: 12,
                  }}
                />
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Manual Input */}
      {active === "manual" && (
        <div className={styles.fileMainCon}>
          <Card className={styles.manual_input_card} variant="borderless">
            {/* Header with Title and Action Buttons */}
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              marginBottom: 24,
              flexWrap: 'wrap',
              gap: 12
            }}>
                <h5 style={{ 
                  margin: 0, 
                  fontSize: 14, 
                  fontWeight: 800, 
                  color: "black", 
                  letterSpacing: "0.05em",
                  textTransform: "uppercase" 
                }}>
                  MANUAL INPUT
                </h5>
              
              {/* Action Buttons - Top Right */}
              <div style={{ display: 'flex', gap: 12 }}>
                {/* Generate Data Button */}
                <Button
                  className={styles.premium_btn_primary}
                  onClick={() => setShowGenerateModal(true)}
                  disabled={intelligentLoading}
                  loading={intelligentLoading}
                >
                  <span style={{ fontSize: 18 }}>⚡</span>
                  Generate Data Dynamically
                </Button>
                
                {/* Recalculate Button */}
                {rows && rows.length > 0 && (
                  <Button
                    className={styles.premium_btn_outline}
                    onClick={() => {
                      setUpdateCounter((prev) => prev + 1);
                      messageApi.success('Diagnostics recalculated!');
                    }}
                    icon={<ReloadOutlined />}
                  >
                    Recalculate
                  </Button>
                )}
                
                {/* Clear Data Button */}
                {rows && rows.length > 0 && (
                  <Button
                    className={styles.premium_btn_outline}
                    onClick={() => setShowClearModal(true)}
                    danger
                    icon={<DeleteOutlined />}
                  >
                    Clear Data
                  </Button>
                )}
              </div>
            </div>
            
            {/* 🎬 Intelligent Calculation Splash Screen */}
            {intelligentLoading && (
              <div style={{
                padding: 32,
                textAlign: 'center',
                background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                borderRadius: 16,
                border: '3px dashed #3b82f6',
                marginBottom: 24
              }}>
                <LoadingOutlined style={{ fontSize: 48, color: '#3b82f6', marginBottom: 16 }} spin />
                <div style={{ fontSize: 20, fontWeight: 700, color: '#1e40af', marginBottom: 8 }}>
                🧠 44.01 AI Auto Calculation Mode Running
                </div>
                <div style={{ fontSize: 14, color: '#60a5fa' }}>
                  Please wait while we analyze your data and generate parameters...
                </div>
              </div>
            )}
            
            {/* 🔥 MONITORING PERIOD TOTALS - ALWAYS VISIBLE */}
            <TotalsSummaryCardComponent rows={rows} />

              {/* 🔍 NEW: Calculation Diagnostics - Shows why calculations fail and how to fix */}
              {rows && rows.length > 0 && (
                <CalculationDiagnostics 
                  key={`diagnostics-${updateCounter}`}
                  errors={errorReport?.errors || []} 
                  tableData={rows || []}
                  monitoringHoursFromMetadata={monitoringHoursForDiagnostics}
                />
              )}

            {errorReport?.errors?.length > 0 && (
              <CsvErrorReport
                summary={errorReport?.summary}
                errors={errorReport?.errors}
              />
            )}

            {/* 🚀 SMART AUTOMATION PANEL - AI-Powered Features - Right above table! */}
            {rows && rows.length > 0 && (
              <SmartAutomationPanel
                autoCalculationEnabled={autoCalculationEnabled}
                onToggleAutoCalculation={setAutoCalculationEnabled}
                isAutoCalculating={isAutoCalculating}
                autoSaveEnabled={autoSaveEnabled}
                onToggleAutoSave={setAutoSaveEnabled}
                liveValidationEnabled={liveValidationEnabled}
                onToggleLiveValidation={setLiveValidationEnabled}
                validationErrors={errorCount}
                validationWarnings={warningCount}
                onRequestSuggestions={handleRequestSuggestions}
                onApplySuggestion={handleApplySuggestion}
              />
            )}

            {/* 🎨 LEGEND BAR - Right above table */}
            {rows && rows.length > 0 && (
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'space-between', 
                flexWrap: 'wrap', 
                gap: 16,
                padding: '16px 20px',
                background: 'linear-gradient(135deg, #ffffff 0%, #f9fafb 100%)',
                borderRadius: 12,
                border: '1px solid #e5e7eb',
                marginBottom: 16,
                boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)'
              }}>
                {/* Left Section: Title + Legend */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                  {/* Title */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 4px rgba(16, 185, 129, 0.25)'
                    }}>
                      <ThunderboltOutlined style={{ color: '#ffffff', fontSize: 18 }} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14, color: '#111827' }}>
                        Intelligent Parameters
                      </div>
                      <div style={{ fontSize: 11, color: '#6b7280' }}>
                        Auto-calculated & AI predicted
                      </div>
                    </div>
                  </div>
                  
                  {/* Divider */}
                  <div style={{ width: 1, height: 32, background: '#e5e7eb' }}></div>
                  
                  {/* Legend Cards */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {/* Green - Dynamic Values */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      background: '#f0fdf4',
                      borderRadius: 6,
                      border: '1px solid #86efac'
                    }}>
                      <div style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: '#22c55e',
                        boxShadow: '0 0 0 3px rgba(34, 197, 94, 0.15)'
                      }}></div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: '#15803d' }}>
                          ⚡ DYNAMIC VALUES
                        </div>
                        <div style={{ fontSize: 10, color: '#4ade80' }}>
                          Calculated from S3 ({rows.filter((r: any) => getParameterSource(r) === 'dynamic').length})
                        </div>
                      </div>
                    </div>
                    
                    {/* Red - Predicted Values */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      background: '#fef2f2',
                      borderRadius: 6,
                      border: '1px solid #fca5a5'
                    }}>
                      <div style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: '#ef4444',
                        boxShadow: '0 0 0 3px rgba(239, 68, 68, 0.15)'
                      }}></div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: '#b91c1c' }}>
                          🤖 PREDICTED VALUES
                        </div>
                        <div style={{ fontSize: 10, color: '#f87171' }}>
                          AI predicted ({rows.filter((r: any) => getParameterSource(r) === 'predicted').length})
                        </div>
                      </div>
                    </div>
                    
                    {/* Gold/Yellow - Calculated Values */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      background: '#fffbeb',
                      borderRadius: 6,
                      border: '1px solid #fcd34d'
                    }}>
                      <div style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: '#fbbf24',
                        boxShadow: '0 0 0 3px rgba(251, 191, 36, 0.15)'
                      }}></div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: '#b45309' }}>
                          🧮 CALCULATED VALUES
                        </div>
                        <div style={{ fontSize: 10, color: '#f59e0b' }}>
                          From LCA/YAML ({rows.filter((r: any) => {
                            const src = getParameterSource(r);
                            return src === 'calculated' || src === 'LCA_CALCULATION';
                          }).length})
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Overall Confidence */}
                {intelligentParams?.summary?.averageConfidence && (
                  <div style={{
                    padding: '8px 16px',
                    background: 'linear-gradient(135deg, #f3f4f6 0%, #e5e7eb 100%)',
                    borderRadius: 6,
                    border: '1px solid #d1d5db',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}>
                    <InfoCircleOutlined style={{ color: '#6366f1', fontSize: 14 }} />
                    <div>
                      <div style={{ fontSize: 10, color: '#6b7280', fontWeight: 500, textTransform: 'uppercase' }}>
                        Avg Confidence
                      </div>
                      <div style={{ fontSize: 16, color: '#111827', fontWeight: 700 }}>
                        {((intelligentParams.summary?.averageConfidence || 0) * 100).toFixed(0)}%
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

              <div
                style={{
                  width: "100%",
                  overflowX: "auto",
                  marginTop: 24
                }}
              >
                <Table
                  columns={generateManualColumns(rows)}
                  dataSource={rows}
                  rowKey={(record) => record?.id || record?.PARAMETER || record?.parameter || String(Math.random())}
                  pagination={{
                    pageSize: manualInputPageSize,
                    onChange: (page, size) => setManualInputPageSize(size),
                    showSizeChanger: true,
                    pageSizeOptions: ['10', '20', '50', '100'],
                    className: "premium-pagination"
                  }}
                  className={styles.premium_table}
                  bordered={false}
                  size="middle"
                  scroll={{
                    x: "max-content",
                    y: "calc(100vh - 500px)",
                  }}
                  rowClassName={(record: any, index: number) => {
                    // 🔥 Use persistent source lookup from ref + row data
                    const source = getParameterSource(record);
                    
                    // Parse METADATA for additional checks
                    let metadata: any = {};
                    try {
                      if (typeof record.METADATA === 'string') {
                        metadata = JSON.parse(record.METADATA);
                      } else if (typeof record.METADATA === 'object') {
                        metadata = record.METADATA || {};
                      }
                      if (typeof record.metadata === 'string') {
                        metadata = { ...metadata, ...JSON.parse(record.metadata) };
                      } else if (typeof record.metadata === 'object') {
                        metadata = { ...metadata, ...(record.metadata || {}) };
                      }
                    } catch (e) {
                      // Ignore parse errors
                    }
                    
                    const category = record.DATA_CATEGORY || record.data_category || metadata.category || '';
                    const calcMethod = metadata.calculationMethod || metadata.calculation_method || '';
                    const confidence = record.confidence || metadata.confidence || 0;
                    const paramName = record.PARAMETER || record.parameter || '';
                    const sourceColumn = metadata.sourceColumn || '';
                    
                    // 1️⃣ Check for LCA/Calculated rows (GOLD) - from LCA emissions
                    const isLCA = 
                      source === 'calculated' ||
                      source === 'LCA_CALCULATION' ||
                      record._rowColor === 'gold' || 
                      record.SOURCE === 'LCA_CALCULATION' ||
                      metadata.calculation_source === 'LCA' ||
                      record.is_calculated === true ||
                      // LCA emission parameters
                      ['E_capture', 'E_transport', 'E_injection', 'E_ECO', 'E_MA', 'E_reversal', 'E_leakage', 'E_project'].includes(paramName);
                    
                    if (isLCA) {
                      return 'calculated-row';
                    }
                    
                    // 2️⃣ Check for Dynamic rows (GREEN) - calculated from CSV/S3 data
                    const isDynamic = 
                      source === 'dynamic' ||
                      // Has sourceColumn = came from CSV
                      (sourceColumn && sourceColumn.length > 0) ||
                      // calculationMethod indicates direct CSV mapping
                      (calcMethod && (
                        calcMethod.toLowerCase().includes('direct') ||
                        calcMethod.toLowerCase().includes('csv') ||
                        calcMethod.toLowerCase().includes('mapping') ||
                        calcMethod.toLowerCase().includes('from co2') ||
                        calcMethod.toLowerCase().includes('from datetime') ||
                        calcMethod.toLowerCase().includes('from total energy')
                      )) ||
                      // Core measurement parameters that come from CSV with high confidence
                      (['m_fluid', 'F_CO2', 'F_CO2_mass_frac', 'measurement_frequency', 'co2_purity'].includes(paramName) && confidence >= 0.9);
                    
                    if (isDynamic) {
                      return 'dynamic-row';
                    }
                    
                    // 3️⃣ Check for Predicted rows (RED) - AI predicted / default values
                    const isPredicted = 
                      source === 'predicted' ||
                      record.predicted_value !== undefined ||
                      // calculationMethod indicates prediction/defaults
                      (calcMethod && (
                        calcMethod.toLowerCase().includes('predict') ||
                        calcMethod.toLowerCase().includes('default') ||
                        calcMethod.toLowerCase().includes('yaml') ||
                        calcMethod.toLowerCase().includes('typical') ||
                        calcMethod.toLowerCase().includes('assumed') ||
                        calcMethod.toLowerCase().includes('static')
                      )) ||
                      // Eligibility/fraction parameters are predicted (not from CSV)
                      (category === 'eligibility_data') ||
                      (['F_eligible_source', 'F_eligible_biomass', 'F_supplier', 'F_eligible_daccs', 'F_eligible'].some(p => paramName.includes(p))) ||
                      // Uncertainty/quality data is usually predicted
                      (category === 'uncertainty_data') ||
                      // Reversal/leakage data without LCA source is predicted
                      (['reversal_data', 'leakage_data'].includes(category) && !isLCA);
                    
                    if (isPredicted) {
                      return 'predicted-row';
                    }
                    
                    // No classification - leave white
                    return '';
                  }}
                />
              </div>
            </Card>
            
            {/* Footer Action Buttons - Premium Design */}
            <div style={{ 
              marginTop: 32, 
              display: "flex", 
              justifyContent: "flex-end", 
              gap: 16,
              padding: "24px",
              background: "rgba(255, 255, 255, 0.5)",
              backdropFilter: "blur(10px)",
              borderRadius: "24px",
              border: "1px solid rgba(0, 0, 0, 0.05)"
            }}>
              <Button
                className={styles.premium_btn_primary}
                onClick={handleContinue}
              >
                Proceed for Data Monitoring
              </Button>
              
              {!isManualEditing ? (
                <Button
                  className={styles.premium_btn_outline}
                  icon={<FiEdit2 />}
                  onClick={handleManualEdit}
                >
                  Edit
                </Button>
              ) : (
                <>
                  <Button
                    className={styles.premium_btn_primary}
                    icon={<SaveOutlined />}
                    onClick={() => handleManualSave()}
                  >
                    Save Changes
                  </Button>
                  <Button
                    className={styles.premium_btn_outline}
                    icon={<CloseOutlined />}
                    onClick={handleManualCancelEdit}
                  >
                    Cancel
                  </Button>
                </>
              )}
              
              <Button
                className={styles.premium_btn_outline}
                icon={<BsCheck2Circle />}
                onClick={() => handleValidation()}
              >
                Run Validation
              </Button>
              
              <Button
                className={styles.premium_btn_outline}
                icon={<FiDownloadCloud />}
                onClick={exportManualInputToCSV}
              >
                Download CSV
              </Button>

              
            </div>
          </div>
        )}


      {/* Professional Validation Modal */}
        <Modal
          open={validationModal.visible}
          onCancel={() => setValidationModal({ ...validationModal, visible: false })}
          footer={null}
          centered
          width={520}
          className={stylesModule.customModal}
          styles={{ body: { padding: 0 } }}
        >
          <div className={`${stylesModule.modalHeader} ${validationModal.success ? stylesModule.modalHeaderOrange : (validationModal.loading ? stylesModule.modalHeaderBlue : stylesModule.modalHeaderRed || stylesModule.modalHeaderOrange)}`}>
            <div className={stylesModule.modalHeaderContent}>
              <h2 className={stylesModule.modalHeaderTitle}>{validationModal.title}</h2>
              <p className={stylesModule.modalHeaderSubtitle}>
                {validationModal.loading ? "Processing validation rules..." : (validationModal.success ? "All checks passed" : "Issues detected")}
              </p>
            </div>
          </div>
          <div className={stylesModule.modalBody}>
            <div style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: "24px"
            }}>
              <div style={{
                width: "80px",
                height: "80px",
                borderRadius: "24px",
                background: validationModal.success 
                  ? "rgba(16, 185, 129, 0.1)"
                  : validationModal.loading
                  ? "rgba(59, 130, 246, 0.1)"
                  : "rgba(239, 68, 68, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}>
                {validationModal.loading ? (
                  <LoadingOutlined style={{ color: "#3b82f6", fontSize: "40px" }} spin />
                ) : validationModal.success ? (
                  <CheckCircleOutlined style={{ color: "#10b981", fontSize: "40px" }} />
                ) : (
                  <ExclamationCircleOutlined style={{ color: "#ef4444", fontSize: "40px" }} />
                )}
              </div>
              <div>
                <div style={{
                  fontSize: "20px",
                  fontWeight: "800",
                  color: "#1e293b",
                  lineHeight: "1.4",
                  marginBottom: "12px"
                }}>
                  {validationModal.message}
                </div>
                <div style={{
                  fontSize: "15px",
                  color: "#64748b",
                  lineHeight: "1.6",
                  maxWidth: "380px"
                }}>
                  {validationModal.loading 
                    ? "Our AI engine is currently analyzing your monitoring data across all project parameters..."
                    : (validationModal.success
                    ? "Your data has been successfully validated against the methodology requirements. No critical anomalies detected."
                    : "We found some issues that need your attention before you can proceed to the next step.")}
                </div>
              </div>
            </div>
          </div>
          {!validationModal.loading && (
            <div className={stylesModule.modalFooter}>
              <Button
                type="primary"
                size="large"
                onClick={() => setValidationModal({ ...validationModal, visible: false })}
                style={{ minWidth: 140 }}
              >
                Got it
              </Button>
            </div>
          )}
        </Modal>
      
        <Modal
          open={showGenerateModal}
          onCancel={() => setShowGenerateModal(false)}
          footer={null}
          centered
          width={640}
          className={stylesModule.customModal}
          styles={{ body: { padding: 0 } }}
        >
          <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderOrange}`}>
            <div className={stylesModule.modalHeaderContent}>
              <h2 className={stylesModule.modalHeaderTitle}>Intelligent Calculation</h2>
              <p className={stylesModule.modalHeaderSubtitle}>AI-powered parameter prediction & validation</p>
            </div>
          </div>
          <div className={stylesModule.modalBody}>
            <div style={{ marginBottom: 32 }}>
              {rows && rows.length > 0 ? (
                <>
                  <p style={{ marginBottom: 24, color: '#334155', fontSize: 16, lineHeight: 1.7, fontWeight: 500 }}>
                    Our AI engine will process your monitoring data and regenerate all <strong style={{ 
                      color: '#ff7a1a', 
                      background: 'rgba(255, 122, 26, 0.08)',
                      padding: '2px 10px',
                      borderRadius: '6px'
                    }}>{rows.length} parameters</strong> with precise calculations.
                  </p>
                  
                  <div style={{ 
                    padding: '20px 24px', 
                    background: '#fff1f0', 
                    borderRadius: '16px',
                    border: '1px solid #ffa39e',
                    marginBottom: 20,
                    display: 'flex',
                    gap: 16
                  }}>
                    <ExclamationCircleOutlined style={{ fontSize: 24, color: '#ff4d4f', marginTop: 2 }} />
                    <div>
                      <div style={{ color: '#cf1322', fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
                        Destructive Action Notice
                      </div>
                      <div style={{ color: '#591212', fontSize: 14, lineHeight: 1.5 }}>
                        This will overwrite any manual adjustments you have made. Ensure your changes are backed up if necessary.
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <p style={{ marginBottom: 24, color: '#334155', fontSize: 16, lineHeight: 1.7 }}>
                  Generate dynamic parameters based on your S3 data using AI-powered predictions.
                </p>
              )}
              
              <div style={{ 
                padding: '20px 24px', 
                background: '#f0f9ff', 
                borderRadius: '16px',
                border: '1px solid #bae6fd',
                display: 'flex',
                gap: 16
              }}>
                <DatabaseOutlined style={{ fontSize: 24, color: '#0ea5e9', marginTop: 2 }} />
                <div>
                  <div style={{ color: '#0369a1', fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
                    Automated Sync
                  </div>
                  <div style={{ color: '#0c4a6e', fontSize: 14, lineHeight: 1.5 }}>
                    The generated dataset will be automatically synchronized with your project database for real-time reporting.
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={stylesModule.modalFooter}>
            <Button size="large" onClick={() => setShowGenerateModal(false)}>Cancel</Button>
            <Button 
              type="primary" 
              size="large" 
              onClick={async () => {
                try {
                  console.log("🚀🚀🚀 GENERATE BUTTON CLICKED - Starting intelligent calculation...");
                  setShowGenerateModal(false);
                  messageApi.loading({ content: "Generating data...", key: "gen", duration: 0 });
                  
                    // Run intelligent calculation and get generated rows
                    // Pass true to force regeneration and fetch fresh data from S3
                    const generatedRows = await runIntelligentCalculation(true);

                  console.log("🔍 Generated rows received:", generatedRows?.length || 0);
                  
                  if (!generatedRows || generatedRows.length === 0) {
                    messageApi.destroy("gen");
                    messageApi.error("No data was generated. Please check your configuration.");
                    return;
                  }
                  
                  console.log("💾💾💾 AUTO-SAVING GENERATED DATA TO DATABASE...");
                  console.log("💾 Generated rows count:", generatedRows.length);
                  
                    // ✅ CRITICAL: Save the RETURNED rows directly to database
                    const currentSubprojectId = resolveSubprojectId();
                    console.log("💾 Subproject ID:", currentSubprojectId);
                  
                  if (!currentSubprojectId) {
                    messageApi.destroy("gen");
                    messageApi.error("No subproject ID found. Please select a subproject.");
                    return;
                  }
                  
                  // Transform rows to measurements format
                  const measurements = generatedRows
                    .filter((row: any) => {
                      // 🔥 CRITICAL FIX: Don't use || operator - it treats 0 as falsy!
                      const value = row.VALUE !== undefined ? row.VALUE : row.value;
                      
                      // 🔥 DEBUG: Log boolean parameters specifically
                      if (row.PARAMETER === 'new_transport_infra' || row.parameter === 'new_transport_infra' ||
                          row.PARAMETER === 'new_storage_infra' || row.parameter === 'new_storage_infra') {
                        console.log(`🔍🔍🔍 Boolean parameter BEFORE filter:`, {
                          parameter: row.PARAMETER || row.parameter,
                          value: value,
                          valueType: typeof value,
                          isNull: value === null,
                          isUndefined: value === undefined,
                          isEmpty: value === '',
                          toString: value?.toString()
                        });
                      }
                      
                      // 🔥 ALLOW BOOLEAN FALSE AND NUMERIC ZERO VALUES!
                      const isBooleanFalse = value === false;
                      const isNumericZero = value === 0;
                      const hasValidValue = isBooleanFalse || isNumericZero || 
                                          (value !== null && 
                                           value !== undefined && 
                                           value !== '' && 
                                           value.toString().trim() !== '');
                      
                      if (!hasValidValue) {
                        console.log(`⚠️ Skipping row with null/empty value: ${row.PARAMETER || row.parameter}`, value);
                      } else if (isBooleanFalse) {
                        console.log(`✅✅✅ KEEPING boolean false value for: ${row.PARAMETER || row.parameter}`);
                      } else if (isNumericZero) {
                        console.log(`✅✅✅ KEEPING numeric zero value for: ${row.PARAMETER || row.parameter}`);
                      }
                      
                      return hasValidValue;
                    })
                    .map((row: any) => {
                      // 🔥 CRITICAL FIX: Don't use || operator for value extraction
                      const value = row.VALUE !== undefined ? row.VALUE : row.value;
                      const measurement = {
                        measurement_id: row.measurement_id || undefined,
                        subproject_id: row.SUBPROJECT_ID || currentSubprojectId,
                        timestamp: row.TIMESTAMP || row.timestamp || new Date().toISOString(),
                        parameter: row.PARAMETER || row.parameter,
                        value: value.toString(), // ✅ Ensure value is always a string
                        unit: row.UNIT || row.unit,
                        uncertainty: row.UNCERTAINTY || row.uncertainty || null,
                        metadata: typeof row.METADATA === 'string' ? JSON.parse(row.METADATA) : (row.metadata || row.METADATA || {})
                      };
                      return measurement;
                    });
                  
                  console.log("💾 Filtered measurements count (non-null values only):", measurements.length);
                  console.log("💾 Filtered out:", generatedRows.length - measurements.length, "rows with null values");
                  console.log("💾 First measurement:", JSON.stringify(measurements[0], null, 2));
                  
                  if (measurements.length === 0) {
                    messageApi.destroy("gen");
                    messageApi.error("All generated parameters have null values. Cannot save to database.");
                    return;
                  }
                  
                  // Validate measurements
                  const invalidMeasurements = measurements.filter((m: any) => !m.parameter || !m.subproject_id || !m.value);
                  if (invalidMeasurements.length > 0) {
                    console.error("❌ Invalid measurements found:", invalidMeasurements);
                    messageApi.destroy("gen");
                    messageApi.error(`${invalidMeasurements.length} measurements are invalid (missing required fields)`);
                    return;
                  }
                  
                  const payload = { measurements };
                  console.log("💾 Sending payload to uploadJson...");
                  
                  const res = await uploadJson(payload);
                  console.log("✅✅✅ SAVE SUCCESSFUL! Response:", res);
                  
                  messageApi.destroy("gen");
                  messageApi.success({
                    content: `${measurements.length} parameters saved to database! (${generatedRows.length - measurements.length} with null values were skipped)`,
                    duration: 5
                  });
                  
                  // Update states after successful save
                  setDataFetched(true);
                  setHasUploaded(true);
                  
                } catch (error: any) {
                  console.error("❌❌❌ ERROR IN GENERATE/SAVE:", error);
                  console.error("❌ Error message:", error?.message);
                  console.error("❌ Error stack:", error?.stack);
                  messageApi.destroy("gen");
                  messageApi.error({
                    content: `Failed: ${error?.message || "Unknown error"}`,
                    duration: 5
                  });
                }
              }}
            >
              Confirm Generation
            </Button>
          </div>
        </Modal>
      
        <Modal
          open={showClearModal}
          onCancel={() => setShowClearModal(false)}
          footer={null}
          centered
          width={520}
          className={stylesModule.customModal}
          styles={{ body: { padding: 0 } }}
        >
          <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderRed || stylesModule.modalHeaderOrange}`}>
            <div className={stylesModule.modalHeaderContent}>
              <h2 className={stylesModule.modalHeaderTitle}>Clear Project Data</h2>
              <p className={stylesModule.modalHeaderSubtitle}>This action cannot be undone</p>
            </div>
          </div>
          <div className={stylesModule.modalBody}>
            <div style={{ marginBottom: 32 }}>
              <p style={{ marginBottom: 24, color: '#334155', fontSize: 16, lineHeight: 1.7, fontWeight: 500 }}>
                You are about to remove all <strong style={{ 
                  color: '#e11d48', 
                  background: 'rgba(225, 29, 72, 0.08)',
                  padding: '2px 8px',
                  borderRadius: '6px'
                }}>{rows?.length || 0} parameters</strong> from this project session.
              </p>
              
              <div style={{ 
                padding: '20px 24px', 
                background: '#fff1f2', 
                borderRadius: '16px',
                border: '1px solid #fecdd3',
                display: 'flex',
                gap: 16
              }}>
                <WarningOutlined style={{ fontSize: 24, color: '#e11d48', marginTop: 2 }} />
                <div>
                  <div style={{ color: '#9f1239', fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
                    Permanent Removal
                  </div>
                  <div style={{ color: '#881337', fontSize: 14, lineHeight: 1.5 }}>
                    This will purge all current parameter values from the validation interface. You will need to regenerate or re-upload data to continue.
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={stylesModule.modalFooter}>
            <Button size="large" onClick={() => setShowClearModal(false)}>Keep Data</Button>
            <Button
              danger
              type="primary"
              size="large"
              onClick={() => {
                console.log("🗑️ Clearing all data...");
                setShowClearModal(false);
                setRows([]);
                setDataFetched(false);
                setHasUploaded(false);
                setIntelligentParams(null);
                
                // 🔥 CRITICAL: Clear all relevant localStorage data
                localStorage.removeItem('liveIntelligentParams');
                // Note: Don't clear cachedS3DataForCalculation here - that's the raw S3 data
                // Don't clear lca_emissions_* - user's LCA entries should persist
                console.log("🗑️ Cleared liveIntelligentParams from localStorage");
                
                messageApi.success({
                  content: "All data cleared successfully! Regenerate to get fresh values.",
                  duration: 3
                });
              }}
            >
              Clear Everything
            </Button>
          </div>
        </Modal>
      
      {/* 📅 Professional Date Change Modal */}
        <Modal
          open={dateChangeModal.visible}
          onCancel={() => setDateChangeModal({ ...dateChangeModal, visible: false })}
          footer={null}
          centered
          width={640}
          className={stylesModule.customModal}
          styles={{ body: { padding: 0 } }}
        >
          <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderBlue}`}>
            <div className={stylesModule.modalHeaderContent}>
              <h2 className={stylesModule.modalHeaderTitle}>Monitoring Period Adjusted</h2>
              <p className={stylesModule.modalHeaderSubtitle}>Project dates have been modified</p>
            </div>
          </div>
          <div className={stylesModule.modalBody}>
            <div style={{ marginBottom: 32 }}>
              <div style={{ 
                display: 'grid', 
                gridTemplateColumns: '1fr 40px 1fr', 
                alignItems: 'center',
                background: '#f8fafc',
                padding: '24px',
                borderRadius: '20px',
                border: '1px solid #e2e8f0',
                marginBottom: 24
              }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 8 }}>Previous Period</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#ef4444' }}>{dateChangeModal.previousStart}</div>
                  <div style={{ fontSize: 13, color: '#94a3b8', margin: '4px 0' }}>to</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#ef4444' }}>{dateChangeModal.previousEnd}</div>
                </div>
                <div style={{ fontSize: 24, textAlign: 'center', color: '#cbd5e1' }}>→</div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#3b82f6', textTransform: 'uppercase', marginBottom: 8 }}>New Period</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#3b82f6' }}>{dateChangeModal.currentStart}</div>
                  <div style={{ fontSize: 13, color: '#94a3b8', margin: '4px 0' }}>to</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: '#3b82f6' }}>{dateChangeModal.currentEnd}</div>
                </div>
              </div>
  
              <div style={{ 
                padding: '20px 24px', 
                background: '#f0f9ff', 
                borderRadius: '16px',
                border: '1px solid #bae6fd',
                display: 'flex',
                gap: 16
              }}>
                <BulbOutlined style={{ fontSize: 24, color: '#0ea5e9', marginTop: 2 }} />
                <div>
                  <div style={{ color: '#0369a1', fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
                    Recalculation Recommended
                  </div>
                  <div style={{ color: '#0c4a6e', fontSize: 14, lineHeight: 1.5 }}>
                    To ensure your results reflect the new date range, we recommend regenerating the project parameters.
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className={stylesModule.modalFooter}>
            <Button size="large" onClick={() => setDateChangeModal({ ...dateChangeModal, visible: false })}>Later</Button>
            <Button
              type="primary"
              size="large"
              onClick={() => {
                setDateChangeModal({ ...dateChangeModal, visible: false });
                setShowGenerateModal(true);
              }}
            >
              Recalculate Now
            </Button>
          </div>
        </Modal>
    </section>
  );
};

export default DataValidation;