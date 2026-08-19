import { useEffect, useState, useCallback } from "react";
import styles from "./Monitoring.module.css";
import { 
  Flex, 
  message, 
  Button, 
  Tag, 
  Divider, 
  Card, 
  Typography, 
  Row, 
  Col, 
  Statistic, 
  Progress, 
  Space,
  Badge,
  Tooltip,
  Modal,
  Table,
  Alert,
  Descriptions,
  Empty
} from "antd";
import {
  BarChartOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  WarningOutlined,
  FileTextOutlined,
  DatabaseOutlined,
  SafetyOutlined,
  RocketOutlined,
  ArrowLeftOutlined,
  DownloadOutlined,
  EyeOutlined,
  InfoCircleOutlined,
  ThunderboltOutlined,
  StarOutlined,
  GlobalOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CloudServerOutlined,
  ApiOutlined,
  EnvironmentOutlined,
  SyncOutlined
} from "@ant-design/icons";

import { useAppContext } from "@/context/AppContext";
import { CalculateEngine } from "@/app/services/api/calculateEngine";
import ValidationErrors from "./Components/ValidationErrors";
import ComplianceStatus from "./Components/ComplianceStatus";
import CriticalParameters from "./Components/CriticalParameters";
import ActionRequired from "./Components/ActionRequired";
import MethodologyDocuments from "./Components/MethodologyDocuments";
import { getSubProjectName } from "@/app/utils/localStorage";
import { exportMonitoringToPDF } from "@/app/utils/pdfExport";
import { FaFilePdf } from "react-icons/fa";
import Image from "next/image";
import {
  getIsometricMonitoringRequirements,
  getIsometricStorageLocations,
  getIsometricMeasurementLocations,
  getIsometricSensors,
  createIsometricMonitoringSubmission,
} from "@/app/services/api/isometricAPI";

interface IAppProps {
  // errorReport removed - now using context ✅
}

const Monitoring: React.FC<IAppProps> = () => {
  const [isExportingPDF, setIsExportingPDF] = useState<boolean>(false);
  const [messageApi, contextHolder] = message.useMessage();
  const { setCurrent, setNavigateFrom, errorReport } = useAppContext();
  const summary = errorReport?.summary || null;
  const errors = errorReport?.errors || [];
  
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

  // ─── Isometric Monitoring State ───
  const [isIsometricConnected, setIsIsometricConnected] = useState(false);
  const [isometricProjectId, setIsometricProjectId] = useState<string | null>(null);
  const [monitoringReqs, setMonitoringReqs] = useState<any[]>([]);
  const [storageLocations, setStorageLocations] = useState<any[]>([]);
  const [measurementLocations, setMeasurementLocations] = useState<any[]>([]);
  const [sensors, setSensors] = useState<any[]>([]);
  const [isoLoading, setIsoLoading] = useState(false);
  const [isoError, setIsoError] = useState('');

  const loadIsometricData = useCallback(async () => {
    try {
      const token = localStorage.getItem('isometricAccessToken');
      const projId = localStorage.getItem('isometricProjectId');
      if (!token || !projId) return;
      setIsIsometricConnected(true);
      setIsometricProjectId(projId);
      setIsoLoading(true);
      setIsoError('');

      const [reqsRes, storageRes, measRes, sensorsRes] = await Promise.allSettled([
        getIsometricMonitoringRequirements(projId),
        getIsometricStorageLocations(projId),
        getIsometricMeasurementLocations(projId),
        getIsometricSensors(),
      ]);

      if (reqsRes.status === 'fulfilled' && reqsRes.value?.success) {
        setMonitoringReqs(reqsRes.value.data?.nodes || reqsRes.value.data || []);
      }
      if (storageRes.status === 'fulfilled' && storageRes.value?.success) {
        setStorageLocations(storageRes.value.data?.nodes || storageRes.value.data || []);
      }
      if (measRes.status === 'fulfilled' && measRes.value?.success) {
        setMeasurementLocations(measRes.value.data?.nodes || measRes.value.data || []);
      }
      if (sensorsRes.status === 'fulfilled' && sensorsRes.value?.success) {
        setSensors(sensorsRes.value.data?.nodes || sensorsRes.value.data || []);
      }
    } catch (err: any) {
      setIsoError(err.message || 'Failed to load Isometric monitoring data');
    } finally {
      setIsoLoading(false);
    }
  }, []);

  // ✅ ADD THIS NEW useEffect
  useEffect(() => {
    console.log("🔍 Monitoring - errorReport from context:", errorReport);
    if (!errorReport) {
      console.warn("⚠️ No errorReport in context on Monitoring page load");
    } else {
      console.log("✅ errorReport loaded:", {
        summary: errorReport.summary,
        scope: errorReport.scope,
        errors: errorReport.errors?.length || 0,
        warnings: errorReport.warnings?.length || 0,
      });
    }
    loadIsometricData();
  }, [errorReport, loadIsometricData]);

  // useEffect(() => {
  //   const fetchData = async () => {

  //     try {
  //       const data: any = await getDashboardData();

  //       setApiData({
  //         totalRecords: data.totalRecords || 0,
  //         data: Array.isArray(data.data) ? data.data : [],
  //       });
  //     } catch (error) {
  //       console.error("Error fetching dashboard data:", error);
  //     } finally {
  //       setLoading(false);
  //     }
  //   };

  //   fetchData();
  // }, []);

  // const firstRecord = apiData?.data?.[0] || null;

  const handleContinue = async () => {
    try {
      if (errors && Array.isArray(errors) && errors.length > 0) {
        setWarningModal({
          visible: true,
          title: "Validation Errors Detected",
          message: "Please correct all validation errors before proceeding to verification."
        });
        return;
      }

      console.log("🔄 Starting calculation engine...");
      messageApi.loading({
        content: 'Running calculation engine...',
        key: 'calc-progress',
        duration: 0
      });

      const res = await CalculateEngine();
      
      if (res?.jobId) {
        localStorage.setItem("jobId", res.jobId);
        console.log("✅ Calculation complete! jobId stored:", res.jobId);
        
        messageApi.success({
          content: 'Calculation completed successfully!',
          key: 'calc-progress',
          duration: 2
        });
        
        setNavigateFrom("continue");
        setCurrent(7); // Report Generation is step 7 (after Data Monitoring at step 6)
      } else {
        throw new Error("No jobId received from calculation engine");
      }
    } catch (error: any) {
      console.error("❌ Calculate Engine error:", error);
      const errorMsg = error?.message || "An unexpected error occurred during calculation.";
      
      messageApi.error({
        content: `Calculation failed: ${errorMsg}`,
        key: 'calc-progress',
        duration: 5
      });
      
      setErrorModal({
        visible: true,
        title: "Calculation Failed",
        message: errorMsg
      });
    }
  };
  const handlePrevious = async () => {
    setNavigateFrom("previous");
    setCurrent(5); // Data Validation is step 5 (after Compliance)
  };

  const handleExportPDF = async () => {
    setIsExportingPDF(true);
    try {
      const exportData = {
        projectName: getSubProjectName() || "Monitoring Report",
        uploadDate: new Date().toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        validationStatus: "Active",
        measurements: summary?.totalRows || 0,
        summary: errorReport?.summary,
        errors: errorReport?.errors,
        warnings: errorReport?.warnings,
        scope: errorReport?.scope,
      };

      exportMonitoringToPDF(exportData);
      setSuccessModal({
        visible: true,
        title: "PDF Export Successful",
        message: "Your monitoring report has been exported successfully!"
      });
    } catch (error: any) {
      console.error("PDF export error:", error);
      setErrorModal({
        visible: true,
        title: "PDF Export Failed",
        message: "Failed to export PDF: " + (error?.message || "Unknown error")
      });
    } finally {
      setIsExportingPDF(false);
    }
  };

  return (
    <div className={styles.MonitoringPage}>
      {contextHolder}
      {/* Content directly on animated background */}
      <div id="monitoring-content">
        {/* Modern Header Section */}
        <Card className={styles.headerCard}>
          <div className={styles.header}>
            <div className={styles.headerContent}>
              <div className={styles.headerIcon}>
                <BarChartOutlined />
              </div>
              <div className={styles.headerText}>
                <Typography.Title level={2} className={styles.headerTitle}>
                  Data Monitoring Dashboard
                </Typography.Title>
                <Typography.Text className={styles.headerSubtitle}>
                  Comprehensive analysis and validation of your carbon capture data
                </Typography.Text>
              </div>
            </div>
              <div className={styles.headerActions}>
                <Badge 
                  count={summary?.totalRows || 0} 
                  style={{ backgroundColor: '#ff914d' }}
                  title="Total Records"
                />
                <Button
                  type="default"
                  icon={<ArrowLeftOutlined />}
                  onClick={handlePrevious}
                  className={styles.backButton}
                  size="large"
                >
                  Back to Mapping
                </Button>
              </div>
          </div>
        </Card>

        {/* Project Information Card */}
        <Card className={styles.projectCard}>
          <div className={styles.projectHeader}>
            <div className={styles.projectInfo}>
              <div className={styles.projectIcon}>
                <DatabaseOutlined />
              </div>
              <div className={styles.projectDetails}>
                <Typography.Title level={4} className={styles.projectName}>
                  {getSubProjectName() || "Unnamed Project"}
                </Typography.Title>
                <Typography.Text className={styles.projectSubtitle}>
                  Carbon Capture Monitoring Report
                </Typography.Text>
              </div>
            </div>
            <div className={styles.projectStats}>
              <div className={styles.statItem}>
                <CalendarOutlined className={styles.statIcon} />
                <div className={styles.statContent}>
                  <Typography.Text className={styles.statLabel}>Upload Date</Typography.Text>
                  <Typography.Text className={styles.statValue}>
                    {new Date().toLocaleDateString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </Typography.Text>
                </div>
              </div>
              <div className={styles.statItem}>
                <SafetyOutlined className={styles.statIcon} />
                <div className={styles.statContent}>
                  <Typography.Text className={styles.statLabel}>Status</Typography.Text>
                  <Tag className={styles.statusTag}>
                    <CheckCircleOutlined /> Active
                  </Tag>
                </div>
              </div>
              <div className={styles.statItem}>
                <FileTextOutlined className={styles.statIcon} />
                <div className={styles.statContent}>
                  <Typography.Text className={styles.statLabel}>Measurements</Typography.Text>
                  <Typography.Text className={styles.statValue}>
                    {summary?.totalRows || 0}
                  </Typography.Text>
                </div>
              </div>
            </div>
          </div>
        </Card>
        <div className={styles.ValidationSummary}>
          <h4>Validation Summary</h4>
          <div className={styles.ValidationSummaryCon}>
            {/* Total Records */}
            <div className={styles.ReadingCard}>
              <div className={styles.imageCon}>
                <Image
                  src="/DataMonitoringPage/validRowsIcon.svg"
                  alt="Total Records"
                  width={80}
                  height={80}
                />
                <div className={styles.imgbgOrange}></div>
              </div>
              <div className={styles.cardContent}>
                <h5>Valid Rows</h5>
                <strong>{summary?.validRows || 0}</strong>
              </div>
            </div>
            <Divider type="vertical" className={styles.divider} />
            {/* Parameter */}
            <div className={styles.ReadingCard}>
              <div className={styles.imageCon}>
                <Image
                  src="/DataMonitoringPage/invalidRowsIcon.svg"
                  alt="Total Records"
                  width={80}
                  height={80}
                />
                <div className={styles.imgbgBlue}></div>
              </div>
              <div className={styles.cardContent}>
                <h5>Invalid Rows</h5>
                <strong>{summary?.invalidRows || 0}</strong>
              </div>
            </div>
            <Divider type="vertical" className={styles.divider} />

            {/* Value */}
            <div className={styles.ReadingCard}>
              <div className={styles.imageCon}>
                <Image
                  src="/DataMonitoringPage/anomaliesIcon.svg"
                  alt="Total Records"
                  width={80}
                  height={80}
                />
                <div className={styles.imgbgGreen}></div>
              </div>
              <div className={styles.cardContent}>
                <h5>Warnings</h5>
                <strong>{summary?.warningCount || 0}</strong>
              </div>
            </div>
            <Divider type="vertical" className={styles.divider} />

            {/* Quality */}
            <div className={styles.ReadingCard}>
              <div className={styles.cardContent}>
                <h5>Data Quality</h5>
                <strong>{summary?.totalRows ? Math.round(((summary.validRows || 0) / summary.totalRows) * 100) : 0}%</strong>
              </div>
              <div className={styles.imageCon}>
                <Image
                  src="/DataMonitoringPage/dataQualityIcon.svg"
                  alt="Total Records"
                  width={80}
                  height={80}
                />
                <div className={styles.imgbgYellow}></div>
              </div>
            </div>
          </div>
        </div>

        <ValidationErrors data={errorReport} />

        <ComplianceStatus />

        <CriticalParameters data={errorReport} scope={errorReport?.scope} />
        <ActionRequired data={errorReport} />

        

        {/* Modern Action Buttons */}
        <Card className={styles.actionCard}>
          <div className={styles.actionButtons}>
            <Space size="large" wrap>
              <Tooltip title="Continue to verification process">
                <Button
                  type="default"
                  icon={<RocketOutlined />}
                  onClick={handleContinue}
                  className={styles.primaryButton}
                  size="large"
                >
                  Proceed for Data Verification
                </Button>
              </Tooltip>
              
              <Tooltip title="Go back to previous step">
                <Button
                  type="default"
                  icon={<ArrowLeftOutlined />}
                  onClick={handlePrevious}
                  className={styles.secondaryButton}
                  size="large"
                >
                  Previous
                </Button>
              </Tooltip>
              
              <Tooltip title="Export monitoring report as PDF">
                <Button
                  type="default"
                  icon={<DownloadOutlined />}
                  loading={isExportingPDF}
                  onClick={handleExportPDF}
                  className={styles.exportButton}
                  size="large"
                >
                  {isExportingPDF ? "Generating PDF..." : "Export as PDF"}
                </Button>
              </Tooltip>
            </Space>
          </div>
        </Card>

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
              className={styles.modalButton}
            >
              Continue
            </Button>
          ]}
          centered
          width={480}
          className={styles.professionalModal}
        >
          <div className={styles.modalContent}>
            <div className={styles.modalIcon}>
              <CheckCircleOutlined />
            </div>
            <div className={styles.modalText}>
              <div className={styles.modalMessage}>
                {successModal.message}
              </div>
              <div className={styles.modalSubtext}>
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
              className={styles.modalButton}
            >
              Try Again
            </Button>
          ]}
          centered
          width={480}
          className={styles.professionalModal}
        >
          <div className={styles.modalContent}>
            <div className={styles.modalIcon}>
              <ExclamationCircleOutlined />
            </div>
            <div className={styles.modalText}>
              <div className={styles.modalMessage}>
                {errorModal.message}
              </div>
              <div className={styles.modalSubtext}>
                Please check your data and try again.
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
              <WarningOutlined style={{ fontSize: "20px" }} />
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
              className={styles.modalButton}
            >
              OK
            </Button>
          ]}
          centered
          width={480}
          className={styles.professionalModal}
        >
          <div className={styles.modalContent}>
            <div className={styles.modalIcon}>
              <WarningOutlined />
            </div>
            <div className={styles.modalText}>
              <div className={styles.modalMessage}>
                {warningModal.message}
              </div>
              <div className={styles.modalSubtext}>
                Please review the detected issues and take appropriate action.
              </div>
            </div>
          </div>
        </Modal>
      </div>
      {/* End of monitoring-content */}
    </div>
  );
};

export default Monitoring;
