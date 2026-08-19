"use client";

import React, { useEffect, useState } from "react";
import { Button, Table, message, Input, Drawer, Modal, DatePicker, Card, Flex, Typography, Space, Badge, Progress, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  ArrowRightOutlined,
  InboxOutlined,
  EditOutlined,
  SaveOutlined,
  DatabaseOutlined,
  CalendarOutlined,
  FileTextOutlined,
  BarChartOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
  LoadingOutlined,
  RocketOutlined,
  ThunderboltOutlined,
  EyeOutlined,
  SettingOutlined,
  WarningOutlined,
  DownloadOutlined,
  UploadOutlined,
  CloudUploadOutlined
} from "@ant-design/icons";
import dayjs, { Dayjs } from "dayjs";
import styles from "./DataMappings.module.css";
import { FetchMappingData, SaveMappingData } from "@/app/services/api/dataMappings";
import { UpdateProjectDates } from "@/app/services/api/postProjectForm";
import DataQuality from "./DataQuality";
import Visualization from "./Visualization";
import LoadingComponent from "@/app/loading";
import { getIsometricCertifyProjects } from "@/app/services/api/isometricAPI";

interface TableRowData {
  [key: string]: string | number;
  sourceFile: string;
  fileDate: string;
  key: string;
  file_key: string;
}

interface EditableCellProps {
  value: string;
  onChange: (value: string) => void;
  editable: boolean;
}

const EditableCell: React.FC<EditableCellProps> = ({ value, onChange, editable }) => {
  if (editable) {
    return (
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: '100%' }}
      />
    );
  }
  return <span>{value}</span>;
};

const DataMappings: React.FC = () => {
  const [messageApi, contextHolder] = message.useMessage();

  const [startDate, setStartDate] = useState<Dayjs>(() => {
    if (typeof window === "undefined") return dayjs();
    const stored = localStorage.getItem("projectStartDate");
    if (stored && dayjs(stored).isValid()) return dayjs(stored);
    
    // Fallback to selectedProject JSON
    const selectedProject = localStorage.getItem("selectedProject");
    if (selectedProject) {
      try {
        const project = JSON.parse(selectedProject);
        if (project.start_date && dayjs(project.start_date).isValid()) {
          return dayjs(project.start_date);
        }
      } catch (e) {}
    }
    return dayjs();
  });

  const [endDate, setEndDate] = useState<Dayjs>(() => {
    if (typeof window === "undefined") return dayjs();
    const stored = localStorage.getItem("projectEndDate");
    if (stored && dayjs(stored).isValid()) return dayjs(stored);

    // Fallback to selectedProject JSON
    const selectedProject = localStorage.getItem("selectedProject");
    if (selectedProject) {
      try {
        const project = JSON.parse(selectedProject);
        if (project.end_date && dayjs(project.end_date).isValid()) {
          return dayjs(project.end_date);
        }
      } catch (e) {}
    }
    return dayjs();
  });

  const [apiData, setApiData] = useState<any>(null);
  const [fetchLoading, setFetchLoading] = useState<boolean>(false);
  const [saveLoading, setSaveLoading] = useState<boolean>(false);
  const [tableRows, setTableRows] = useState<TableRowData[]>([]);
  const [dataFetched, setDataFetched] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editedData, setEditedData] = useState<TableRowData[]>([]);
  const [showDataQuality, setShowDataQuality] = useState<boolean>(false);
  const [showVisualization, setShowVisualization] = useState<boolean>(false);
  const [dqaLoading, setDqaLoading] = useState<boolean>(false);
  const [dqaProgress, setDqaProgress] = useState<number>(0);
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [currentStepMessage, setCurrentStepMessage] = useState<string>("Initializing analysis...");
  
  // Isometric awareness
  const [isometricProject, setIsometricProject] = useState<any>(null);
  const [isometricSynced, setIsometricSynced] = useState(false);

  // Pagination state
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 10,
  });
  
  // Professional Modal States
  const [successModal, setSuccessModal] = useState({
    visible: false,
    title: "",
    message: ""
  });
  const [errorModal, setErrorModal] = useState({
    visible: false,
    title: "",
    message: ""
  });
  const [warningModal, setWarningModal] = useState({
    visible: false,
    title: "",
    message: ""
  });
  const [infoModal, setInfoModal] = useState({
    visible: false,
    title: "",
    message: ""
  });

  const handleCellChange = (record: TableRowData, dataIndex: string, value: string) => {
    if (!isEditing) return;

    const newEditedData = editedData.map(item => {
      if (item.key === record.key) {
        return { ...item, [dataIndex]: value };
      }
      return item;
    });

    setEditedData(newEditedData);
  };

  const generateColumns = (): ColumnsType<TableRowData> => {
    if (!apiData || !apiData.headers || !Array.isArray(apiData.headers) || apiData.headers.length === 0) {
      return [];
    }

    const columns: ColumnsType<TableRowData> = apiData.headers.map((header: string) => ({
      title: header,
      dataIndex: header,
      key: header,
      width: 180,
      ellipsis: true,
      render: (text: string, record: TableRowData) => {
        const isEditable = header !== 'sourceFile' && header !== 'fileDate' && header !== 'file_key';

        return (
          <EditableCell
            value={text}
            onChange={(newValue) => handleCellChange(record, header, newValue)}
            editable={isEditing && isEditable}
          />
        );
      }
    }));

    columns.push(
      {
        title: "Source File",
        dataIndex: "sourceFile",
        key: "sourceFile",
        width: 200,
        ellipsis: true,
      },
      {
        title: "File Date",
        dataIndex: "fileDate",
        key: "fileDate",
        width: 120,
        render: (date: string) => date && dayjs(date).isValid() ? dayjs(date).format("YYYY-MM-DD") : '—',
      }
    );

    return columns;
  };

  const transformDataToRows = (data: any): TableRowData[] => {
    if (!data || !data.rows || !Array.isArray(data.rows)) {
      console.error("Invalid data structure:", data);
      messageApi.error("Invalid data structure received from API");
      return [];
    }

    const rows: TableRowData[] = [];

    try {
      data.rows.forEach((row: any, index: number) => {
        if (!row.file_key) return; // skip rows without file_key
        const fileKeyParts = row.file_key.split('/');
        const fileDate = fileKeyParts.length >= 3 ? fileKeyParts[2] : '';
        const sourceFile = fileKeyParts.length > 0 ? fileKeyParts[fileKeyParts.length - 1] : '';

        const newRow: TableRowData = {
          sourceFile,
          fileDate,
          key: `${row.file_key}-${row.Datetime || 'unknown'}-${index}`,
          file_key: row.file_key,
          ...row
        };

        rows.push(newRow);
      });
    } catch (error) {
      console.error("Error transforming data:", error);
      messageApi.error("Error processing data");
      return [];
    }

    return rows;
  };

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
    const totalizerDeltaKg =
      totalizerVals.length >= 2 ? Math.max(totalizerVals[totalizerVals.length - 1] - totalizerVals[0], 0) : null;

    return {
      canonicalColumns: {
        datetime: datetimeCol,
        co2_flowrate_kg_hr: flowCol,
        co2_purity: purityCol,
        co2_totalizer_kg: totalizerCol,
      },
      derived: {
        sumFlowKg,
        avgPurityFraction,
        totalizerDeltaKg,
      },
    };
  };

  const loadProjectDates = () => {
    // 🎯 Load project dates from localStorage on mount
    let storedStartDate = localStorage.getItem("projectStartDate");
    let storedEndDate = localStorage.getItem("projectEndDate");
    
    // Fallback to selectedProject JSON if specific keys are missing
    if (!storedStartDate || !storedEndDate) {
      const selectedProjectStr = localStorage.getItem("selectedProject");
      if (selectedProjectStr) {
        try {
          const project = JSON.parse(selectedProjectStr);
          if (!storedStartDate && project.start_date) storedStartDate = project.start_date;
          if (!storedEndDate && project.end_date) storedEndDate = project.end_date;
        } catch (e) {}
      }
    }

    const lastFetchedStartDate = localStorage.getItem("lastFetchedStartDate");
    const lastFetchedEndDate = localStorage.getItem("lastFetchedEndDate");
    
    if (storedStartDate && dayjs(storedStartDate).isValid()) {
      setStartDate(dayjs(storedStartDate));
    }
    if (storedEndDate && dayjs(storedEndDate).isValid()) {
      setEndDate(dayjs(storedEndDate));
    }
    
    // ✅ AUTO-DETECT: If project dates changed, clear cache flags to force refresh
    if (storedStartDate !== lastFetchedStartDate || storedEndDate !== lastFetchedEndDate) {
      localStorage.removeItem("fetchedData");
      localStorage.removeItem("fetchedRecordCount");
      // Clear S3 calculation cache so it gets refreshed with new dates
      localStorage.removeItem("cachedS3DataForCalculation");
      setDataFetched(false);
      setTableRows([]);
      
      // Update visualization dates to match new project dates
      if (storedStartDate) localStorage.setItem("visualizationStartDate", storedStartDate);
      if (storedEndDate) localStorage.setItem("visualizationEndDate", storedEndDate);
      
      setInfoModal({
        visible: true,
        title: "Project Dates Updated",
        message: "Project dates have been modified. Please click 'Fetch Data' to load data for the new date range."
      });
    }
  };

  useEffect(() => {
    loadProjectDates();

    // Listen for project updates to refresh dates immediately
    const handleProjectUpdate = () => {
      loadProjectDates();
    };

    window.addEventListener("projectUpdated", handleProjectUpdate);
    return () => window.removeEventListener("projectUpdated", handleProjectUpdate);
  }, []);

  // ── Isometric awareness: always fetch crediting period dates from Isometric ──
  useEffect(() => {
    const isConnected = localStorage.getItem('isometricConnected') === 'true';
    if (!isConnected) return;

    const fetchIsometricProject = async () => {
      try {
        const result = await getIsometricCertifyProjects();
        if (result.success) {
          const projects = result.data?.nodes || [];
          if (projects.length > 0) {
            const proj = projects[0]; // Use first/primary project
            setIsometricProject(proj);

            // Always sync crediting period dates from Isometric (source of truth)
            const creditingPeriod = proj.crediting_periods?.[0];
            if (creditingPeriod) {
              const cpStart = creditingPeriod.start_date || creditingPeriod.started_on;
              const cpEnd = creditingPeriod.end_date || creditingPeriod.ended_on;

              if (cpStart && dayjs(cpStart).isValid()) {
                setStartDate(dayjs(cpStart));
                localStorage.setItem('projectStartDate', dayjs(cpStart).format('YYYY-MM-DD'));
              }
              if (cpEnd && dayjs(cpEnd).isValid()) {
                setEndDate(dayjs(cpEnd));
                localStorage.setItem('projectEndDate', dayjs(cpEnd).format('YYYY-MM-DD'));
              }
              setIsometricSynced(true);
            }
          }
        }
      } catch {
        // Isometric not available — silently ignore
      }
    };
    fetchIsometricProject();

    // Also listen for sync events dispatched by ProjectForm
    const handleSyncEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.start_date && dayjs(detail.start_date).isValid()) {
        setStartDate(dayjs(detail.start_date));
        localStorage.setItem('projectStartDate', dayjs(detail.start_date).format('YYYY-MM-DD'));
      }
      if (detail?.end_date && dayjs(detail.end_date).isValid()) {
        setEndDate(dayjs(detail.end_date));
        localStorage.setItem('projectEndDate', dayjs(detail.end_date).format('YYYY-MM-DD'));
      }
      setIsometricSynced(true);
    };
    window.addEventListener('isometricProjectSynced', handleSyncEvent);
    return () => window.removeEventListener('isometricProjectSynced', handleSyncEvent);
  }, []);

  // ✅ AUTO-SYNC: Update project dates in database when they change in Data Mapping
  useEffect(() => {
    const syncProjectDates = async () => {
      const projectId = localStorage.getItem("selectedProjectId");
      if (!projectId) return;

      const storedStart = localStorage.getItem("projectStartDate");
      const storedEnd = localStorage.getItem("projectEndDate");
      const currentStart = startDate.format("YYYY-MM-DD");
      const currentEnd = endDate.format("YYYY-MM-DD");

      if (storedStart === currentStart && storedEnd === currentEnd) return;

      try {
        await UpdateProjectDates(projectId, currentStart, currentEnd);
        localStorage.setItem("projectStartDate", currentStart);
        localStorage.setItem("projectEndDate", currentEnd);
        messageApi.success({
          content: "Project dates updated in database",
          duration: 2
        });
      } catch (error: any) {
        console.error("❌ Failed to sync project dates:", error);
        messageApi.error({
          content: `Failed to update dates: ${error.message}`,
          duration: 3
        });
      }
    };

    // Debounce the sync to avoid too many API calls
    const timeoutId = setTimeout(() => {
      syncProjectDates();
    }, 1000); // Wait 1 second after user stops changing dates

    return () => clearTimeout(timeoutId);
  }, [startDate, endDate]); // Run when dates change

  const handleFetch = async () => {
    setFetchLoading(true);
    try {
      const formattedStartDate = startDate.format("YYYY-MM-DD");
      const formattedEndDate = endDate.format("YYYY-MM-DD");

      const res = await FetchMappingData(formattedStartDate, formattedEndDate);
      
      if (res && res.success === false) {
        setErrorModal({
          visible: true,
          title: "Data Fetch Error",
          message: res.message || "Failed to fetch data"
        });
        setTableRows([]);
        setDataFetched(true);
        return;
      }

      if (res && res.Data) {
        console.log("API Response Data:", res.Data);
        setApiData(res.Data);
        const rows = transformDataToRows(res.Data);
        setTableRows(rows);
        setEditedData(rows);
        setDataFetched(true);
        
        // Reset pagination to first page when new data is loaded
        setPagination({
          current: 1,
          pageSize: pagination.pageSize,
        });

        if (rows.length === 0) {
          setWarningModal({
            visible: true,
            title: "No Data Found",
            message: "No data found for the selected date range"
          });
        } else {
          setSuccessModal({
            visible: true,
            title: "Data Fetched Successfully",
            message: `Successfully loaded ${rows.length} records from the selected date range`
          });
          localStorage.setItem("fetchedData", "true");
          // 🔥 CRITICAL FIX: Store record count for monitoring period calculation
          localStorage.setItem("fetchedRecordCount", rows.length.toString());
          console.log(`✅ Stored fetchedRecordCount: ${rows.length} to localStorage`);
          
          // 🔥 CRITICAL: Cache the S3 data for calculation (used by Data Validation)
          const cachedS3Data = {
            data: rows,
            recordCount: rows.length,
            filteredCount: rows.length,
            timestamp: new Date().toISOString(),
            projectId: localStorage.getItem("selectedProjectId") || "",
            subprojectId: localStorage.getItem("selectedSubprojectId") || "",
            normalizedMonitoring: buildNormalizedMonitoring(rows),
          };
          localStorage.setItem("cachedS3DataForCalculation", JSON.stringify(cachedS3Data));
          console.log(`✅ Cached ${rows.length} S3 records for calculation`);
          
          // ✅ Store the fetched date range to detect changes later
          localStorage.setItem("lastFetchedStartDate", formattedStartDate);
          localStorage.setItem("lastFetchedEndDate", formattedEndDate);
          console.log(`✅ Stored last fetched dates: ${formattedStartDate} to ${formattedEndDate}`);
        }
      } else {
        console.warn("No data found in response");
        setWarningModal({
          visible: true,
          title: "No Data Found",
          message: "No data found for the selected date range"
        });
        setTableRows([]);
        setDataFetched(true);
      }
    } catch (error: any) {
      console.error("Error fetching mapping data:", error);

      let errorMessage = "Failed to fetch data";
      if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.message) {
        errorMessage = error.message;
      }

      setErrorModal({
        visible: true,
        title: "Network Error",
        message: errorMessage
      });

      setTableRows([]);
      setDataFetched(true);
    } finally {
      setFetchLoading(false);
    }
  };

  const handleCSVUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        if (!text) { messageApi.error("Empty file"); return; }
        const lines = text.split(/\r?\n/).filter(l => l.trim());
        if (lines.length < 2) { messageApi.error("CSV must have a header row and at least one data row"); return; }

        const headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
        const rows: TableRowData[] = [];
        for (let i = 1; i < lines.length; i++) {
          const vals = lines[i].split(",").map(v => v.trim().replace(/^"|"$/g, ""));
          const row: any = { key: `csv_${i}`, sourceFile: file.name, fileDate: dayjs().format("YYYY-MM-DD"), file_key: `csv_upload_${i}` };
          headers.forEach((h, idx) => { row[h] = vals[idx] ?? ""; });
          rows.push(row);
        }

        setTableRows(rows);
        setEditedData(rows);
        setDataFetched(true);
        setPagination({ current: 1, pageSize: pagination.pageSize });

        localStorage.setItem("fetchedData", "true");
        localStorage.setItem("fetchedRecordCount", rows.length.toString());

        const cachedData = {
          data: rows,
          recordCount: rows.length,
          filteredCount: rows.length,
          timestamp: new Date().toISOString(),
          projectId: localStorage.getItem("selectedProjectId") || "",
          subprojectId: localStorage.getItem("selectedSubprojectId") || "",
          normalizedMonitoring: buildNormalizedMonitoring(rows),
        };
        localStorage.setItem("cachedS3DataForCalculation", JSON.stringify(cachedData));

        setSuccessModal({ visible: true, title: "CSV Uploaded", message: `Successfully loaded ${rows.length} records from ${file.name}` });
      } catch (err: any) {
        messageApi.error(`Failed to parse CSV: ${err.message}`);
      }
    };
    reader.readAsText(file);
    return false; // prevent default upload
  };

  const handleEditClick = () => {
    if (!isEditing) {
      setEditedData([...tableRows]);
    }
    setIsEditing(!isEditing);
  };

  const handleSaveChanges = async () => {
    if (!editedData.length) {
      setWarningModal({
        visible: true,
        title: "No Changes",
        message: "No changes to save"
      });
      return;
    }

    setSaveLoading(true);
    try {
      const updatesArray = editedData.map(({ ...rest }) => {
        return rest;
      });

      const apiPayload = {
        updates: updatesArray
      };

      console.log("Sending data to API:", JSON.stringify(apiPayload, null, 2));

      const response = await SaveMappingData(apiPayload);

      if (response && response.success === false) {
        setErrorModal({
          visible: true,
          title: "Save Error",
          message: response.message || "Failed to save data"
        });
        return;
      }

      setSuccessModal({
        visible: true,
        title: "Data Saved Successfully",
        message: "All changes have been saved successfully"
      });
      setTableRows(editedData);
      setIsEditing(false);

    } catch (error: any) {
      console.error("Error saving data:", error);

      let errorMessage = "Error saving data";
      if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.message) {
        errorMessage = error.message;
      }

      setErrorModal({
        visible: true,
        title: "Save Error",
        message: errorMessage
      });
    } finally {
      setSaveLoading(false);
    }
  };

  // ✅ NEW: Export CSV function
  const handleExportCSV = () => {
    try {
      if (!tableRows || tableRows.length === 0) {
        messageApi.warning("No data available to export");
        return;
      }

      // Get all column keys from the first row
      const headers = Object.keys(tableRows[0]).filter(key => key !== 'key');
      
      // Create CSV header row
      const csvHeaders = headers.join(',');
      
      // Create CSV data rows
      const csvRows = tableRows.map(row => {
        return headers.map(header => {
          const value = row[header];
          // Handle values that contain commas or quotes
          if (value === null || value === undefined) {
            return '';
          }
          const stringValue = String(value);
          if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
            return `"${stringValue.replace(/"/g, '""')}"`;
          }
          return stringValue;
        }).join(',');
      });
      
      // Combine header and rows
      const csvContent = [csvHeaders, ...csvRows].join('\n');
      
      // Create blob and download
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      
      // Generate filename with date range
      const filename = `data_export_${startDate.format('YYYY-MM-DD')}_to_${endDate.format('YYYY-MM-DD')}.csv`;
      
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      messageApi.success(`Exported ${tableRows.length} records successfully!`);
      console.log(`✅ Exported ${tableRows.length} rows to ${filename}`);
    } catch (error) {
      console.error('Error exporting CSV:', error);
      messageApi.error('Failed to export CSV');
    }
  };

  const handleDQAClick = async () => {
    if (tableRows.length === 0) {
      setWarningModal({
        visible: true,
        title: "No Data Available",
        message: "Please fetch data first before running DQA"
      });
      return;
    }
    
    // ✅ Store the current date range for Visualization to use
    localStorage.setItem("visualizationStartDate", startDate.format("YYYY-MM-DD"));
    localStorage.setItem("visualizationEndDate", endDate.format("YYYY-MM-DD"));
    console.log("✅ Stored visualization dates:", {
      startDate: startDate.format("YYYY-MM-DD"),
      endDate: endDate.format("YYYY-MM-DD")
    });
    
    console.log("🚀 Starting DQA with data:", {
      rowCount: tableRows.length,
      sampleRow: tableRows[0],
      columns: Object.keys(tableRows[0])
    });
    
    setDqaLoading(true);
    setDqaProgress(0);
    setCurrentStep(0);
    setCurrentStepMessage("Running data quality analysis...");

    try {
      await new Promise(resolve => setTimeout(resolve, 300));
      setDqaProgress(50);
      setCurrentStepMessage("Analyzing data...");
      setShowDataQuality(true);
      setDqaProgress(100);
      setCurrentStepMessage("Analysis complete");
    } catch {
      messageApi.error("DQA analysis failed");
    } finally {
      setDqaLoading(false);
    }
  };

  const handleDQAProceed = () => {
    setShowDataQuality(false);
    setShowVisualization(true);
  };

  const handleBackFromVisualization = () => {
    setShowVisualization(false);
    setShowDataQuality(false); // Go back to Data Mapping, not DQA
  };

  const handleBackFromDQA = () => {
    setShowDataQuality(false);
  };

  return (
    <>
      {contextHolder}

      {showVisualization ? (
        <div className={styles.visualizationContainer}>
          <div className={styles.visualizationHeader}>
            <h2 style={{ marginBottom: "25px", textAlign: "center" }}>Visualization</h2>
          </div>
          <div className={styles.visualizationContent}>
            <Visualization backProceed={handleBackFromVisualization} />
          </div>
        </div>
      ) : showDataQuality ? (
        <DataQuality 
          onProceed={handleDQAProceed}
          onBack={handleBackFromDQA}
          fetchedData={tableRows}
          onLoadingComplete={() => setDqaLoading(false)}
        />
      ) : (
        <>
            <div className={styles.container}>
              {/* Isometric Sync Banner */}
              {isometricProject && (
                <Card
                  variant="borderless"
                  style={{
                    marginBottom: 16,
                    borderRadius: 16,
                    background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.06) 0%, rgba(37, 99, 235, 0.03) 100%)',
                    border: '1px solid rgba(59, 130, 246, 0.15)',
                  }}
                  styles={{ body: { padding: '16px 20px' } }}
                >
                  <Space size={12} align="center">
                    <ThunderboltOutlined style={{ fontSize: 18, color: '#3b82f6' }} />
                    <div>
                      <Typography.Text strong style={{ fontSize: 13, color: '#1e40af' }}>
                        Isometric Project: {isometricProject.name || isometricProject.id}
                      </Typography.Text>
                      {isometricSynced && (
                        <Typography.Text style={{ fontSize: 12, color: '#3b82f6', display: 'block' }}>
                          <CheckCircleOutlined style={{ marginRight: 4 }} />
                          Date range synced from Isometric crediting period
                        </Typography.Text>
                      )}
                    </div>
                    <Badge
                      status="processing"
                      text={<span style={{ fontSize: 11, color: '#64748b' }}>Connected</span>}
                    />
                  </Space>
                </Card>
              )}

              {/* Modern Date Range Picker */}
              <Card 
                variant="borderless"
                className={styles.dateCard}
                styles={{ body: { padding: 0 } }}
              >
                <div className={styles.dateHeader}>
                  <div className={styles.dateHeaderContent}>
                    <div className={styles.dateIcon}>
                      <CalendarOutlined />
                    </div>
                    <Typography.Title level={2} style={{ 
                      margin: 0, 
                      fontWeight: 800, 
                      letterSpacing: '-0.5px',
                      color: "black",
                      fontSize: "28px"
                    }}>
                      Data Range Selection
                    </Typography.Title>
                  </div>
                  <Badge 
                    count={dataFetched ? tableRows.length : 0} 
                    style={{ backgroundColor: '#ff7a1a', boxShadow: '0 4px 12px rgba(255, 122, 26, 0.3)' }}
                    title="Records loaded"
                  />
                </div>

                <Flex align="center" className={styles.dateRow}>
                  <div className={styles.dateInputGroup}>
                    <label className={styles.dateLabel}>START DATE</label>
                    <DatePicker
                      value={startDate}
                      onChange={(d) => { if (d) { setStartDate(d); localStorage.setItem('projectStartDate', d.format('YYYY-MM-DD')); } }}
                      format="YYYY-MMM-DD"
                      allowClear={false}
                      style={{ borderRadius: 10, fontWeight: 600 }}
                      suffixIcon={<CalendarOutlined />}
                    />
                  </div>

                  <ArrowRightOutlined className={styles.arrowIcon} />

                  <div className={styles.dateInputGroup}>
                    <label className={styles.dateLabel}>END DATE</label>
                    <DatePicker
                      value={endDate}
                      onChange={(d) => { if (d) { setEndDate(d); localStorage.setItem('projectEndDate', d.format('YYYY-MM-DD')); } }}
                      format="YYYY-MMM-DD"
                      allowClear={false}
                      style={{ borderRadius: 10, fontWeight: 600 }}
                      suffixIcon={<CalendarOutlined />}
                    />
                  </div>

                  <Button
                    type="primary"
                    icon={fetchLoading ? <LoadingOutlined /> : <DatabaseOutlined />}
                    onClick={handleFetch}
                    loading={fetchLoading}
                    className={styles.fetchButton}
                    size="large"
                  >
                    {fetchLoading ? "Fetching..." : "Fetch Data"}
                  </Button>

                  <Upload
                    accept=".csv"
                    showUploadList={false}
                    beforeUpload={handleCSVUpload}
                    maxCount={1}
                  >
                    <Button
                      icon={<CloudUploadOutlined />}
                      size="large"
                      style={{ borderRadius: 12, fontWeight: 600 }}
                    >
                      Upload CSV
                    </Button>
                  </Upload>
                </Flex>
              </Card>

              {fetchLoading ? (
                <Card 
                  variant="borderless"
                  className={styles.loadingCard}
                  styles={{ body: { padding: '40px' } }}
                >
                  <div className={styles.loadingContainer}>
                    <LoadingComponent />
                    <Typography.Text className={styles.loadingText}>
                      Fetching data from the server...
                    </Typography.Text>
                  </div>
                </Card>
              ) : (
                  dataFetched && tableRows.length > 0 && (
                    <Card 
                      variant="borderless"
                      className={styles.tableCard}
                      styles={{ body: { padding: '32px' } }}
                    >
                      <div className={styles.tableHeader}>
                        <div className={styles.tableHeaderContent}>
                          <div className={styles.tableIcon}>
                            <DatabaseOutlined />
                          </div>
                          <div>
                            <Typography.Title level={4} className={styles.tableTitle}>
                              Verified Data Records
                            </Typography.Title>
                            <Typography.Text style={{ color: '#64748b', fontSize: '12px', fontWeight: 500 }}>
                              Real-time monitoring data for the selected period
                            </Typography.Text>
                          </div>
                        </div>
  
                        <div className={styles.tableStats}>
                          <Button
                            type="primary"
                            icon={<DownloadOutlined />}
                            onClick={handleExportCSV}
                            disabled={fetchLoading || saveLoading}
                            size="large"
                            className={styles.exportButton}
                            style={{ 
                              background: 'linear-gradient(135deg, #ff7a1a 0%, #ff9a44 100%)',
                              border: 'none',
                              borderRadius: '14px',
                              fontWeight: '700',
                              height: '48px',
                              padding: '0 24px',
                              boxShadow: '0 8px 20px rgba(255, 122, 26, 0.2)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px'
                            }}
                          >
                            Export CSV
                          </Button>
                          <div style={{
                            background: 'rgba(255, 122, 26, 0.05)',
                            padding: '8px 16px',
                            borderRadius: '12px',
                            border: '1px solid rgba(255, 122, 26, 0.1)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px'
                          }}>
                            <CheckCircleOutlined style={{ color: '#ff7a1a' }} />
                            <span style={{ fontWeight: 800, color: '#1a1a1a', fontSize: '13px' }}>
                              {tableRows.length} RECORDS
                            </span>
                          </div>
                        </div>
                      </div>
                    
                      <div className={styles.tableWrapper}>
                        <Table
                          columns={generateColumns()}
                          dataSource={isEditing ? editedData : tableRows}
                          rowKey="key"
                          pagination={{
                            current: pagination.current,
                            pageSize: pagination.pageSize,
                            total: isEditing ? editedData.length : tableRows.length,
                            showSizeChanger: true,
                            showTotal: (total) => (
                              <span style={{ fontWeight: 700, color: '#64748b' }}>
                                Total {total} records
                              </span>
                            ),
                            showQuickJumper: true,
                            pageSizeOptions: ['10', '20', '50', '100'],
                            size: "default",
                            onChange: (page, pageSize) => {
                              setPagination({
                                current: page,
                                pageSize: pageSize || 10,
                              });
                            },
                            onShowSizeChange: (current, size) => {
                              setPagination({
                                current: 1,
                                pageSize: size,
                              });
                            },
                          }}
                          scroll={{ x: "max-content", y: 500 }}
                          bordered={false}
                          size="middle"
                          loading={saveLoading}
                          locale={{ 
                            emptyText: (
                              <div style={{ padding: '40px 0' }}>
                                <InboxOutlined style={{ fontSize: '48px', color: '#cbd5e1', marginBottom: '16px' }} />
                                <p style={{ color: '#64748b', fontWeight: 500 }}>No records found</p>
                              </div>
                            ) 
                          }}
                          className={styles.dataTable}
                        />
                      </div>
                    </Card>
                  )

            )}

            {dataFetched && tableRows.length === 0 && !fetchLoading && (
              <Card className={styles.emptyCard}>
                <div className={styles.emptyState}>
                  <InboxOutlined className={styles.emptyIcon} />
                  <Typography.Title level={4} className={styles.emptyTitle}>
                    No Data Found
                  </Typography.Title>
                  <Typography.Text className={styles.emptyText}>
                    No data available for the selected date range. Please try different dates.
                  </Typography.Text>
                </div>
              </Card>
            )}

          </div>

          <Card className={styles.actionCard}>
            <div className={styles.footerButtons}>
              <Button
                type={isEditing ? "primary" : "default"}
                icon={isEditing ? <SaveOutlined /> : <EditOutlined />}
                onClick={isEditing ? handleSaveChanges : handleEditClick}
                disabled={saveLoading || !dataFetched || tableRows.length === 0}
                loading={saveLoading}
                className={styles.actionButton}
                size="large"
              >
                {isEditing ? "Save Changes" : "Edit Data"}
              </Button>
              <Button
                type="primary"
                icon={dqaLoading ? <LoadingOutlined /> : <BarChartOutlined />}
                onClick={handleDQAClick}
                disabled={fetchLoading || saveLoading || !dataFetched || tableRows.length === 0}
                loading={dqaLoading}
                className={styles.actionButton}
                size="large"
              >
                {dqaLoading ? "Running Anomaly Detection..." : "Run Anomaly Detection"}
              </Button>
            </div>
          </Card>
        </>
      )}

      {/* Professional Success Modal */}
      <Modal
        title={
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "12px",
            fontSize: "18px",
            fontWeight: "700",
            color: "#10b981"
          }}>
            <CheckCircleOutlined style={{ fontSize: "20px" }} />
            {successModal.title}
          </div>
        }
        open={successModal.visible}
        onCancel={() => setSuccessModal({ visible: false, title: "", message: "" })}
        footer={[
          <Button
            key="continue"
            type="primary"
            onClick={() => setSuccessModal({ visible: false, title: "", message: "" })}
            style={{
              height: "40px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
              border: "none",
              fontWeight: "600",
              fontSize: "14px",
              minWidth: "100px"
            }}
          >
            Continue
          </Button>
        ]}
        centered
        width={480}
        style={{ borderRadius: "20px" }}
        styles={{
          content: {
            borderRadius: "20px",
            padding: "24px",
            background: "rgba(255, 255, 255, 0.95)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)"
          },
          header: {
            borderBottom: "2px solid rgba(16, 185, 129, 0.1)",
            paddingBottom: "16px",
            marginBottom: "20px"
          },
          body: { padding: "0 0 20px 0" },
          footer: {
            borderTop: "2px solid rgba(16, 185, 129, 0.1)",
            paddingTop: "16px",
            textAlign: "right"
          }
        }}
      >
        <div style={{
          display: "flex",
          alignItems: "flex-start",
          gap: "16px",
          padding: "20px",
          background: "linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(5, 146, 103, 0.02) 100%)",
          borderRadius: "16px",
          border: "2px solid rgba(16, 185, 129, 0.1)"
        }}>
          <div style={{
            width: "48px",
            height: "48px",
            borderRadius: "12px",
            background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0
          }}>
            <CheckCircleOutlined style={{ color: "#ffffff", fontSize: "24px" }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{
              fontSize: "16px",
              fontWeight: "600",
              color: "#374151",
              lineHeight: "1.5",
              marginBottom: "8px"
            }}>
              {successModal.message}
            </div>
            <div style={{
              fontSize: "14px",
              color: "#6b7280",
              lineHeight: "1.4"
            }}>
              You can now proceed with your data operations.
            </div>
          </div>
        </div>
      </Modal>

      {/* Professional Error Modal */}
      <Modal
        title={
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "12px",
            fontSize: "18px",
            fontWeight: "700",
            color: "#ef4444"
          }}>
            <ExclamationCircleOutlined style={{ fontSize: "20px" }} />
            {errorModal.title}
          </div>
        }
        open={errorModal.visible}
        onCancel={() => setErrorModal({ visible: false, title: "", message: "" })}
        footer={[
          <Button
            key="retry"
            type="primary"
            onClick={() => setErrorModal({ visible: false, title: "", message: "" })}
            style={{
              height: "40px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
              border: "none",
              fontWeight: "600",
              fontSize: "14px",
              minWidth: "100px"
            }}
          >
            Try Again
          </Button>
        ]}
        centered
        width={480}
        style={{ borderRadius: "20px" }}
        styles={{
          content: {
            borderRadius: "20px",
            padding: "24px",
            background: "rgba(255, 255, 255, 0.95)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)"
          },
          header: {
            borderBottom: "2px solid rgba(239, 68, 68, 0.1)",
            paddingBottom: "16px",
            marginBottom: "20px"
          },
          body: { padding: "0 0 20px 0" },
          footer: {
            borderTop: "2px solid rgba(239, 68, 68, 0.1)",
            paddingTop: "16px",
            textAlign: "right"
          }
        }}
      >
        <div style={{
          display: "flex",
          alignItems: "flex-start",
          gap: "16px",
          padding: "20px",
          background: "linear-gradient(135deg, rgba(239, 68, 68, 0.05) 0%, rgba(220, 38, 38, 0.02) 100%)",
          borderRadius: "16px",
          border: "2px solid rgba(239, 68, 68, 0.1)"
        }}>
          <div style={{
            width: "48px",
            height: "48px",
            borderRadius: "12px",
            background: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0
          }}>
            <ExclamationCircleOutlined style={{ color: "#ffffff", fontSize: "24px" }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{
              fontSize: "16px",
              fontWeight: "600",
              color: "#374151",
              lineHeight: "1.5",
              marginBottom: "8px"
            }}>
              {errorModal.message}
            </div>
            <div style={{
              fontSize: "14px",
              color: "#6b7280",
              lineHeight: "1.4"
            }}>
              Please check your connection and try again.
            </div>
          </div>
        </div>
      </Modal>

      {/* Professional Warning Modal */}
      <Modal
        title={
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "12px",
            fontSize: "18px",
            fontWeight: "700",
            color: "#f59e0b"
          }}>
            <ExclamationCircleOutlined style={{ fontSize: "20px" }} />
            {warningModal.title}
          </div>
        }
        open={warningModal.visible}
        onCancel={() => setWarningModal({ visible: false, title: "", message: "" })}
        footer={[
          <Button
            key="ok"
            type="primary"
            onClick={() => setWarningModal({ visible: false, title: "", message: "" })}
            style={{
              height: "40px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
              border: "none",
              fontWeight: "600",
              fontSize: "14px",
              minWidth: "100px"
            }}
          >
            OK
          </Button>
        ]}
        centered
        width={480}
        style={{ borderRadius: "20px" }}
        styles={{
          content: {
            borderRadius: "20px",
            padding: "24px",
            background: "rgba(255, 255, 255, 0.95)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.15)"
          },
          header: {
            borderBottom: "2px solid rgba(245, 158, 11, 0.1)",
            paddingBottom: "16px",
            marginBottom: "20px"
          },
          body: { padding: "0 0 20px 0" },
          footer: {
            borderTop: "2px solid rgba(245, 158, 11, 0.1)",
            paddingTop: "16px",
            textAlign: "right"
          }
        }}
      >
        <div style={{
          display: "flex",
          alignItems: "flex-start",
          gap: "16px",
          padding: "20px",
          background: "linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, rgba(217, 119, 6, 0.02) 100%)",
          borderRadius: "16px",
          border: "2px solid rgba(245, 158, 11, 0.1)"
        }}>
          <div style={{
            width: "48px",
            height: "48px",
            borderRadius: "12px",
            background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0
          }}>
            <ExclamationCircleOutlined style={{ color: "#ffffff", fontSize: "24px" }} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{
              fontSize: "16px",
              fontWeight: "600",
              color: "#374151",
              lineHeight: "1.5",
              marginBottom: "8px"
            }}>
              {warningModal.message}
            </div>
            <div style={{
              fontSize: "14px",
              color: "#6b7280",
              lineHeight: "1.4"
            }}>
              Please complete the required steps before proceeding.
            </div>
          </div>
        </div>
        </Modal>

        {/* DQA Loading Popup Modal */}
        <Modal
          open={dqaLoading}
          closable={false}
          footer={null}
          centered
          width="100vw"
          style={{ 
            top: 0,
            maxWidth: '100vw',
            margin: 0,
            padding: 0
          }}
          styles={{
            content: {
              borderRadius: 0,
              padding: 0,
              background: 'linear-gradient(135deg, #fef3e8 0%, #fff5e6 50%, #ffffff 100%)',
              minHeight: '100vh',
              width: '100vw',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              position: 'relative'
            },
            body: {
              padding: 0,
              width: '100%'
            },
            mask: {
              backdropFilter: 'blur(10px)'
            }
          }}
        >
          <div style={{
            width: '100%',
            maxWidth: '600px',
            padding: '60px 40px',
            textAlign: 'center',
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 10
          }}>
            {/* Animated Background Network/Cloud Elements */}
            <div style={{
              position: 'absolute',
              top: '10%',
              left: '5%',
              width: '120px',
              height: '120px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(223, 118, 38, 0.12) 0%, transparent 70%)',
              filter: 'blur(40px)',
              animation: 'cloudFloat1 8s ease-in-out infinite'
            }} />
            <div style={{
              position: 'absolute',
              top: '20%',
              right: '10%',
              width: '100px',
              height: '100px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(249, 115, 22, 0.1) 0%, transparent 70%)',
              filter: 'blur(40px)',
              animation: 'cloudFloat2 10s ease-in-out infinite 2s'
            }} />
            <div style={{
              position: 'absolute',
              bottom: '15%',
              left: '8%',
              width: '90px',
              height: '90px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(251, 146, 60, 0.08) 0%, transparent 70%)',
              filter: 'blur(35px)',
              animation: 'cloudFloat3 12s ease-in-out infinite 4s'
            }} />
            <div style={{
              position: 'absolute',
              bottom: '20%',
              right: '5%',
              width: '110px',
              height: '110px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(253, 186, 116, 0.1) 0%, transparent 70%)',
              filter: 'blur(45px)',
              animation: 'cloudFloat4 9s ease-in-out infinite 1s'
            }} />
            
            {/* Network Connection Lines */}
            <svg style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              opacity: 0.15,
              pointerEvents: 'none'
            }}>
              <line x1="20%" y1="20%" x2="80%" y2="30%" stroke="#df7626" strokeWidth="1" strokeDasharray="5,5">
                <animate attributeName="stroke-dashoffset" from="0" to="10" dur="2s" repeatCount="indefinite" />
              </line>
              <line x1="15%" y1="70%" x2="75%" y2="80%" stroke="#f97316" strokeWidth="1" strokeDasharray="5,5">
                <animate attributeName="stroke-dashoffset" from="0" to="10" dur="2.5s" repeatCount="indefinite" />
              </line>
              <line x1="30%" y1="25%" x2="25%" y2="75%" stroke="#fb923c" strokeWidth="1" strokeDasharray="5,5">
                <animate attributeName="stroke-dashoffset" from="0" to="10" dur="3s" repeatCount="indefinite" />
              </line>
            </svg>

            {/* Title */}
            <Typography.Title 
              level={1} 
              style={{ 
                fontSize: 38,
                fontWeight: 800,
                background: 'linear-gradient(135deg, #df7626 0%, #f97316 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                marginBottom: 16,
                letterSpacing: '-0.02em'
              }}
            >
              Analyzing Data Quality
            </Typography.Title>

            {/* Subtitle */}
            <Typography.Text style={{ 
              fontSize: 16,
              color: '#6b7280',
              display: 'block',
              marginBottom: 8,
              fontWeight: 500
            }}>
              {currentStepMessage}
            </Typography.Text>

            <Typography.Text style={{ 
              fontSize: 14,
              color: '#9ca3af',
              display: 'block',
              marginBottom: 48
            }}>
              Processing {tableRows.length} records...
            </Typography.Text>

            {/* Progress Bar */}
            <div style={{
              width: '100%',
              maxWidth: '400px',
              margin: '0 auto 24px',
              position: 'relative'
            }}>
              <Progress
                percent={dqaProgress}
                strokeColor={{
                  '0%': '#df7626',
                  '50%': '#f97316',
                  '100%': '#fb923c',
                }}
                trailColor="rgba(223, 118, 38, 0.1)"
                strokeWidth={6}
                showInfo={false}
                style={{
                  marginBottom: 12
                }}
              />
              <div style={{
                textAlign: 'center',
                fontSize: 48,
                fontWeight: 800,
                background: 'linear-gradient(135deg, #df7626 0%, #f97316 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                letterSpacing: '-0.03em',
                lineHeight: 1
              }}>
                {dqaProgress}%
              </div>
            </div>
          </div>

          <style>{`
            @keyframes float {
              0%, 100% { transform: translateY(0px); }
              50% { transform: translateY(-10px); }
            }
            @keyframes pulse {
              0%, 100% { opacity: 1; transform: scale(1); }
              50% { opacity: 0.8; transform: scale(1.05); }
            }
            @keyframes cloudFloat1 {
              0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.6; }
              33% { transform: translate(20px, -30px) scale(1.1); opacity: 0.8; }
              66% { transform: translate(-15px, 25px) scale(0.9); opacity: 0.7; }
            }
            @keyframes cloudFloat2 {
              0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.5; }
              33% { transform: translate(-25px, 30px) scale(1.15); opacity: 0.7; }
              66% { transform: translate(20px, -20px) scale(0.95); opacity: 0.6; }
            }
            @keyframes cloudFloat3 {
              0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.4; }
              50% { transform: translate(30px, -35px) scale(1.2); opacity: 0.65; }
            }
            @keyframes cloudFloat4 {
              0%, 100% { transform: translate(0, 0) scale(1); opacity: 0.55; }
              50% { transform: translate(-20px, 25px) scale(1.1); opacity: 0.75; }
            }
            @keyframes drawCircleAnom {
              0% { stroke-dashoffset: 251; }
              50% { stroke-dashoffset: 0; }
              100% { stroke-dashoffset: -251; }
            }
            @keyframes drawPathAnom {
              0% { stroke-dashoffset: 100; }
              50% { stroke-dashoffset: 0; }
              100% { stroke-dashoffset: -100; }
            }
          `}</style>
        </Modal>
      </>
    );
  };

export default DataMappings;