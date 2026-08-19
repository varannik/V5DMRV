"use client";

import React, { useState, useEffect } from "react";
import {
  Card,
  Button,
  Table,
  Tag,
  Progress,
  Space,
  Row,
  Col,
  Statistic,
  Modal,
  Input,
  message,
  Tooltip,
  Empty,
  Divider,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  WarningOutlined,
  ExclamationCircleOutlined,
  LineChartOutlined,
  RobotOutlined,
  FundOutlined,
  ArrowRightOutlined,
  EditOutlined,
  CheckOutlined,
  CloseOutlined,
} from "@ant-design/icons";
import styles from "./DataQuality.module.css";
import { analyzeFetchedData } from "@/app/utils/anomalyDetection";
import { ParameterAnomaly, DQAResult, FetchedDataRow } from "@/types/dataQuality.types";

const { TextArea } = Input;

interface DataQualityProps {
  onProceed: () => void;
  onBack: () => void;
  fetchedData?: FetchedDataRow[];
  onLoadingComplete?: () => void;
}

const DataQuality: React.FC<DataQualityProps> = ({ onProceed, onBack, fetchedData = [], onLoadingComplete }) => {
  const [messageApi, contextHolder] = message.useMessage();
  const [dqaResult, setDqaResult] = useState<DQAResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedAnomaly, setSelectedAnomaly] = useState<ParameterAnomaly | null>(null);
  const [correctionModalVisible, setCorrectionModalVisible] = useState(false);
  const [correctionNotes, setCorrectionNotes] = useState("");
  const [anomalies, setAnomalies] = useState<ParameterAnomaly[]>([]);
  const [pagination, setPagination] = useState({ current: 1, pageSize: 10 });

  useEffect(() => {
    if (fetchedData && fetchedData.length > 0) {
      console.log("📦 DataQuality received data:", {
        rowCount: fetchedData.length,
        sampleRow: fetchedData[0],
        allColumns: Object.keys(fetchedData[0])
      });
      runDQA();
    } else {
      console.warn("⚠️ DataQuality: No data received or empty data array");
    }
  }, [fetchedData]);

  const runDQA = async () => {
    setLoading(true);

    try {
      let result: DQAResult;
      let usedBackend = false;

      // Try real DQA backend service first
      try {
        const { API_BASE_URL } = await import('@/app/services/schema');
        const csvRows = fetchedData.map(row => Object.values(row).join(',')).join('\n');
        const headers = Object.keys(fetchedData[0] || {}).join(',');
        const csvData = `${headers}\n${csvRows}`;

        const res = await fetch(`${API_BASE_URL}dqa/detect-anomalies`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId: localStorage.getItem('tenantId') || 'default',
            projectId: localStorage.getItem('selectedProjectId') || '',
            subprojectId: localStorage.getItem('selectedSubprojectId') || '',
            csvData,
          }),
        });

        if (res.ok) {
          const backendResult = await res.json();
          if (backendResult.success && backendResult.data) {
            const bd = backendResult.data;
            const anomalies = (bd.anomalies || []).map((a: any) => ({
              parameter: a.parameter || a.column,
              currentValue: a.value ?? a.currentValue ?? 0,
              threshold: { min: a.min ?? 0, max: a.max ?? 100 },
              unit: a.unit || '',
              detection: {
                isAnomaly: true,
                severity: a.severity || 'warning',
                confidence: a.confidence || 0.8,
                models: a.models || { heuristic: true, statistical: false, deepLearning: false },
              },
              timestamp: a.timestamp || new Date().toISOString(),
              sourceFile: a.sourceFile || '',
              status: 'pending' as const,
            }));
            const critical = anomalies.filter((a: any) => a.detection.severity === 'critical').length;
            const warning = anomalies.filter((a: any) => a.detection.severity === 'warning').length;
            result = {
              totalRecords: bd.totalRecords || fetchedData.length,
              anomaliesDetected: bd.anomaliesDetected || anomalies.length,
              overallScore: bd.overallScore ?? (anomalies.length ? Math.max(0, 100 - anomalies.length * 2) : 100),
              parametersChecked: bd.parametersChecked || Object.keys(fetchedData[0] || {}).length,
              anomalies,
              summary: bd.summary || { critical, warning, normal: anomalies.length - critical - warning },
            };
            usedBackend = true;
          } else {
            throw new Error('Backend DQA returned unsuccessful response');
          }
        } else {
          throw new Error(`DQA service returned ${res.status}`);
        }
      } catch (backendErr) {
        console.warn('Backend DQA unavailable, falling back to local detection:', backendErr);
        result = analyzeFetchedData(fetchedData);
      }

      console.log(`DQA analysis complete (${usedBackend ? 'backend ML' : 'local threshold'}):`, {
        totalRecords: result.totalRecords,
        anomaliesDetected: result.anomaliesDetected,
        overallScore: result.overallScore,
      });

      setDqaResult(result);
      setAnomalies(result.anomalies);
      setLoading(false);

      const complianceRate = fetchedData.length > 0
        ? Number((((fetchedData.length - result.anomaliesDetected) / fetchedData.length) * 100).toFixed(2))
        : 100;

      localStorage.setItem('dqaResults', JSON.stringify({
        anomaliesDetected: result.anomaliesDetected,
        overallScore: result.overallScore,
        complianceRate: complianceRate,
        totalRecords: result.totalRecords,
        parametersChecked: result.parametersChecked,
        processedRecords: fetchedData.length
      }));

      onLoadingComplete?.();

      if (result.anomalies.length > 0) {
        import('@/app/utils/chatContext').then(({ storeAnomaliesContext }) => {
          storeAnomaliesContext(result.anomalies);
        }).catch(() => {});
      }

      if (result.anomaliesDetected > 0) {
        messageApi.warning(
          `DQA Complete${usedBackend ? ' (ML)' : ''}: ${result.anomaliesDetected} anomalies detected across ${result.parametersChecked} parameters`
        );
      } else {
        messageApi.success(`DQA Complete${usedBackend ? ' (ML)' : ''}: No anomalies detected - All data passes quality checks!`);
      }

    } catch (error) {
      console.error("Error running DQA:", error);
      messageApi.error("Failed to run DQA analysis");
      setLoading(false);
      onLoadingComplete?.();
    }
  };

  const handleAcknowledge = async (anomaly: ParameterAnomaly) => {
    const updatedAnomalies = anomalies.map((a) =>
      a === anomaly ? { ...a, status: "acknowledged" as const } : a
    );
    setAnomalies(updatedAnomalies);
    
    // Save feedback to backend
    await saveFeedbackToBackend(anomaly, 'acknowledged', null, null);
    
    messageApi.success(`Anomaly acknowledged for ${anomaly.parameter}`);
  };

  const handleCorrect = (anomaly: ParameterAnomaly) => {
    setSelectedAnomaly(anomaly);
    setCorrectionModalVisible(true);
  };

  const handleCancelAnomaly = async (anomaly: ParameterAnomaly) => {
    const updatedAnomalies = anomalies.map((a) =>
      a === anomaly ? { ...a, status: "cancelled" as const } : a
    );
    setAnomalies(updatedAnomalies);
    
    // Save feedback to backend (rejected = false positive)
    await saveFeedbackToBackend(anomaly, 'rejected', 'Marked as false positive by user', null);
    
    messageApi.success(`Anomaly reported as false positive: ${anomaly.parameter}`);
  };

  const submitCorrection = async () => {
    if (!selectedAnomaly) return;

    const updatedAnomalies = anomalies.map((a) =>
      a === selectedAnomaly
        ? { ...a, status: "corrected" as const, notes: correctionNotes }
        : a
    );
    setAnomalies(updatedAnomalies);
    
    // Parse corrected value from notes if provided
    const correctedValue = extractCorrectedValue(correctionNotes);
    
    // Save feedback to backend
    await saveFeedbackToBackend(selectedAnomaly, 'corrected', correctionNotes, correctedValue);
    
    // Show detailed success message
    messageApi.success({
      content: `✅ Data correction completed successfully! 
      Parameter: ${selectedAnomaly.parameter}
      Status: Corrected and validated
      Notes: ${correctionNotes || 'No additional notes provided'}
      The anomaly has been resolved and data quality improved.`,
      duration: 4,
    });
    
    setCorrectionModalVisible(false);
    setCorrectionNotes("");
    setSelectedAnomaly(null);
  };
  
  /**
   * Extract corrected value from notes if format is "corrected value: X"
   */
  const extractCorrectedValue = (notes: string): number | null => {
    if (!notes) return null;
    const match = notes.match(/corrected value[:\s]+(\d+\.?\d*)/i);
    return match ? parseFloat(match[1]) : null;
  };
  
  /**
   * Save feedback to backend for ML model improvement
   */
    const saveFeedbackToBackend = async (
    anomaly: ParameterAnomaly,
    feedbackType: string,
    feedbackNotes: string | null,
    correctedValue: number | null
  ) => {
    try {
      // Get IDs from individual keys first, then fallback to projectDetails
      const tenantId = localStorage.getItem('tenantId');
      const projectId = localStorage.getItem('selectedProjectId');
      const subprojectId = localStorage.getItem('selectedSubprojectId');

      let fallbackDetails: any = {};
      const projectDetailsStr = localStorage.getItem('projectDetails');
      if (projectDetailsStr) {
        try {
          fallbackDetails = JSON.parse(projectDetailsStr);
        } catch (e) {
          console.warn('Failed to parse project details fallback:', e);
        }
      }
      
      const feedbackData = {
        tenantId: tenantId || fallbackDetails?.tenant_id,
        projectId: projectId || fallbackDetails?.project_id,
        subprojectId: subprojectId || fallbackDetails?.subproject_id,
        anomaly: {
          parameter: anomaly.parameter,
          timestamp: anomaly.timestamp,
          value: anomaly.currentValue,
          threshold: anomaly.threshold,
          severity: anomaly.detection.severity,
          confidence: anomaly.detection.confidence,
          sourceFile: anomaly.sourceFile,
          unit: anomaly.unit
        },
        feedbackType,
        feedbackNotes,
        correctedValue,
        userId: (() => { try { const auth = JSON.parse(localStorage.getItem("auth") || "{}"); return auth.email || auth.username || "user"; } catch { return "user"; } })()
      };
      
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || '/api/'}anomaly-feedback/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(feedbackData)
      });
      
      const result = await response.json();
      
      if (result.success) {
        console.log('✅ Feedback saved to backend:', result.data);
        
        // If false positive was reported, show ML improvement message
        if (feedbackType === 'rejected' && result.data?.suggested_adjustment) {
          messageApi.info({
            content: `🤖 ML Model Learning: Threshold adjustment suggested for ${anomaly.parameter}`,
            duration: 3
          });
        }
      } else {
        console.error('❌ Failed to save feedback:', result.error);
      }
      
    } catch (error) {
      console.error('❌ Error saving feedback to backend:', error);
      // Don't show error to user - feedback is saved locally in UI
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case "critical":
        return "#ff4d4f";
      case "warning":
        return "#faad14";
      default:
        return "#52c41a";
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "acknowledged":
        return "blue";
      case "corrected":
        return "green";
      case "cancelled":
        return "default";
      default:
        return "orange";
    }
  };

  const columns: ColumnsType<ParameterAnomaly> = [
    {
      title: "Parameter",
      dataIndex: "parameter",
      key: "parameter",
      width: 220,
      fixed: "left",
      render: (text: string) => (
        <Tooltip title={text}>
          <div className={styles.parameterCell}>
            <strong>{text}</strong>
          </div>
        </Tooltip>
      ),
    },
    {
      title: "Current Value",
      dataIndex: "currentValue",
      key: "currentValue",
      width: 130,
      align: "center",
      render: (value: number, record: ParameterAnomaly) => (
        <Tag color={getSeverityColor(record.detection.severity)}>
          <strong>{value.toFixed(2)} {record.unit}</strong>
        </Tag>
      ),
    },
    {
      title: "Threshold Range",
      key: "threshold",
      width: 150,
      align: "center",
      render: (_: any, record: ParameterAnomaly) => (
        <div className={styles.thresholdRange}>
          <div>{record.threshold.min} - {record.threshold.max}</div>
          <div style={{ fontSize: "11px", color: "#999" }}>{record.unit}</div>
        </div>
      ),
    },
    {
      title: "Severity",
      dataIndex: ["detection", "severity"],
      key: "severity",
      width: 110,
      align: "center",
      render: (severity: string) => {
        const icon =
          severity === "critical" ? (
            <ExclamationCircleOutlined />
          ) : (
            <WarningOutlined />
          );
        return (
          <Tag icon={icon} color={getSeverityColor(severity)}>
            {severity.toUpperCase()}
          </Tag>
        );
      },
    },
    {
      title: "Model Detection",
      key: "models",
      width: 180,
      align: "center",
      render: (_: any, record: ParameterAnomaly) => (
        <Space size={[4, 4]} wrap>
          <Tooltip title="Heuristic Model">
            <Tag
              color={record.detection.models.heuristic ? "blue" : "default"}
              icon={<FundOutlined />}
            >
              H
            </Tag>
          </Tooltip>
          <Tooltip title="Statistical Model">
            <Tag
              color={record.detection.models.statistical ? "purple" : "default"}
              icon={<LineChartOutlined />}
            >
              S
            </Tag>
          </Tooltip>
          <Tooltip title="Deep Learning Model">
            <Tag
              color={record.detection.models.deepLearning ? "green" : "default"}
              icon={<RobotOutlined />}
            >
              DL
            </Tag>
          </Tooltip>
        </Space>
      ),
    },
    {
      title: "Confidence",
      dataIndex: ["detection", "confidence"],
      key: "confidence",
      width: 120,
      align: "center",
      render: (confidence: number) => (
        <Progress
          percent={Math.round(confidence * 100)}
          size="small"
          strokeColor={{
            "0%": "#ff4d4f",
            "50%": "#faad14",
            "100%": "#52c41a",
          }}
        />
      ),
    },
    {
      title: "Timestamp",
      dataIndex: "timestamp",
      key: "timestamp",
      width: 160,
      render: (timestamp: string) => (
        <span style={{ fontSize: "12px" }}>{timestamp}</span>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 120,
      align: "center",
      render: (status: string) => (
        <Tag color={getStatusColor(status)}>
          {status.toUpperCase()}
        </Tag>
      ),
    },
    {
      title: "Actions",
      key: "actions",
      width: 220,
      fixed: "right",
      align: "center",
      render: (_: any, record: ParameterAnomaly) => {
        if (record.status !== "pending") {
          const statusConfig = {
            corrected: { color: "#52c41a", icon: <CheckCircleOutlined />, text: "Corrected" },
            acknowledged: { color: "#1890ff", icon: <CheckCircleOutlined />, text: "Acknowledged" },
            cancelled: { color: "#8c8c8c", icon: <CloseCircleOutlined />, text: "Cancelled" }
          };
          
          const config = statusConfig[record.status as keyof typeof statusConfig];
          
          return (
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              gap: '6px',
              color: config.color,
              fontWeight: 600,
              fontSize: '12px'
            }}>
              {config.icon}
              <span>{config.text}</span>
            </div>
          );
        }

        return (
          <Space size="small" wrap>
            <Tooltip title="Acknowledge this anomaly">
              <Button
                type="primary"
                size="small"
                icon={<CheckOutlined />}
                onClick={() => handleAcknowledge(record)}
                className={styles.actionButton}
              >
                Ack
              </Button>
            </Tooltip>
            <Tooltip title="Add correction details">
              <Button
                type="default"
                size="small"
                icon={<EditOutlined />}
                onClick={() => handleCorrect(record)}
                className={styles.actionButton}
              >
                Correct
              </Button>
            </Tooltip>
            <Tooltip title="Mark as false positive">
              <Button
                danger
                size="small"
                icon={<CloseOutlined />}
                onClick={() => handleCancelAnomaly(record)}
                className={styles.actionButton}
              />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  if (!dqaResult) {
    return (
      <div className={styles.emptyState}>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="No data available for analysis"
        >
          <p>Please fetch data from the Data Mapping page first</p>
        </Empty>
      </div>
    );
  }

  return (
    <>
      {contextHolder}
      <div className={styles.container}>
        {/* Header */}
        <div className={styles.header}>
          <div className={styles.headerTitle}>
            <RobotOutlined className={styles.headerIcon} />
            <h2>Data Quality Assessment</h2>
          </div>
          <Button
            type="text"
            icon={<ArrowRightOutlined style={{ transform: 'rotate(180deg)' }} />}
            onClick={onBack}
            className={styles.backButton}
          >
            Back to Mapping
          </Button>
        </div>

        {/* Summary Cards */}
        <Row gutter={[24, 24]} className={styles.summaryRow}>
          <Col xs={24} sm={12} lg={6}>
            <Card className={styles.summaryCard}>
              <Statistic
                title="Overall Score"
                value={dqaResult.overallScore}
                suffix="%"
                valueStyle={{
                  color: dqaResult.overallScore >= 90 ? "#52c41a" : "#faad14",
                }}
                prefix={
                  dqaResult.overallScore >= 90 ? (
                    <CheckCircleOutlined />
                  ) : (
                    <WarningOutlined />
                  )
                }
              />
              <Progress
                percent={dqaResult.overallScore}
                strokeColor={{
                  "0%": "#ff4d4f",
                  "50%": "#faad14",
                  "100%": "#52c41a",
                }}
                showInfo={false}
              />
            </Card>
          </Col>

          <Col xs={24} sm={12} lg={6}>
            <Card className={styles.summaryCard}>
              <Statistic
                title="Total Records Analyzed"
                value={dqaResult.totalRecords}
                prefix={<LineChartOutlined />}
              />
            </Card>
          </Col>

          <Col xs={24} sm={12} lg={6}>
            <Card className={styles.summaryCard}>
              <Statistic
                title="Parameters Checked"
                value={dqaResult.parametersChecked}
                prefix={<FundOutlined />}
              />
            </Card>
          </Col>

          <Col xs={24} sm={12} lg={6}>
            <Card className={styles.summaryCard}>
              <Statistic
                title="Anomalies Detected"
                value={dqaResult.anomaliesDetected}
                valueStyle={{
                  color: dqaResult.anomaliesDetected > 0 ? "#ff4d4f" : "#52c41a",
                }}
                prefix={
                  dqaResult.anomaliesDetected > 0 ? (
                    <CloseCircleOutlined />
                  ) : (
                    <CheckCircleOutlined />
                  )
                }
              />
            </Card>
          </Col>
        </Row>

        {/* Severity Breakdown */}
        <Card className={styles.breakdownCard}>
          <h3>Severity Breakdown</h3>
          <Row gutter={[16, 16]}>
            <Col xs={24} md={8}>
              <div className={styles.severityItem}>
                <div style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #ff4d4f 0%, #ff7875 100%)',
                  boxShadow: '0 2px 8px rgba(255, 77, 79, 0.4)'
                }}></div>
                <span className={styles.severityLabel}>Critical:</span>
                <span className={styles.severityValue} style={{ color: '#ff4d4f' }}>
                  {dqaResult.summary?.critical || anomalies.filter(a => a.detection.severity === 'critical').length}
                </span>
              </div>
            </Col>
            <Col xs={24} md={8}>
              <div className={styles.severityItem}>
                <div style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #ff914d 0%, #ffb07c 100%)',
                  boxShadow: '0 2px 8px rgba(255, 145, 77, 0.4)'
                }}></div>
                <span className={styles.severityLabel}>Warning:</span>
                <span className={styles.severityValue} style={{ color: '#ff914d' }}>
                  {dqaResult.summary?.warning || anomalies.filter(a => a.detection.severity === 'warning').length}
                </span>
              </div>
            </Col>
            <Col xs={24} md={8}>
              <div className={styles.severityItem}>
                <div style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)',
                  boxShadow: '0 2px 8px rgba(82, 196, 26, 0.4)'
                }}></div>
                <span className={styles.severityLabel}>Normal:</span>
                <span className={styles.severityValue} style={{ color: '#52c41a' }}>
                  {dqaResult.summary?.normal || (dqaResult.totalRecords - dqaResult.anomaliesDetected)}
                </span>
              </div>
            </Col>
          </Row>
        </Card>

        <Divider />

        {/* Anomalies Table */}
        <Card className={styles.tableCard}>
          <h3>Detected Anomalies</h3>
          {anomalies.length > 0 ? (
            <Table
              columns={columns}
              dataSource={anomalies}
              rowKey={(record) => `${record.parameter}-${record.timestamp}`}
              scroll={{ x: 1400 }}
              pagination={{
                current: pagination.current,
                pageSize: pagination.pageSize,
                showSizeChanger: true,
                pageSizeOptions: ['10', '20', '50', '100'],
                showTotal: (total) => `Total ${total} anomalies`,
                onChange: (page, pageSize) => {
                  setPagination({ current: page, pageSize });
                },
                onShowSizeChange: (current, size) => {
                  setPagination({ current: 1, pageSize: size });
                },
              }}
              loading={loading}
            />
          ) : (
            <Empty
              description="No anomalies detected"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            >
              <CheckCircleOutlined style={{ fontSize: 48, color: "#52c41a" }} />
              <p style={{ marginTop: 16 }}>All parameters within thresholds</p>
            </Empty>
          )}
        </Card>

        {/* Footer Actions */}
        <div className={styles.footer}>
          <Button
            type="primary"
            size="large"
            icon={<ArrowRightOutlined />}
            iconPosition="end"
            onClick={onProceed}
            className={styles.proceedButton}
          >
            Proceed to Visualization
          </Button>
        </div>
      </div>

      {/* Correction Modal */}
      <Modal
        title={`Correct Anomaly: ${selectedAnomaly?.parameter}`}
        open={correctionModalVisible}
        onOk={submitCorrection}
        onCancel={() => {
          setCorrectionModalVisible(false);
          setCorrectionNotes("");
          setSelectedAnomaly(null);
        }}
        okText="Submit Correction"
        width={600}
        className={styles.correctionModal}
      >
        {selectedAnomaly && (
          <div className={styles.correctionModal}>
            <div className={styles.correctionInfo}>
              <p>
                <strong>Current Value:</strong>{" "}
                <Tag color="red">
                  {selectedAnomaly.currentValue?.toFixed(2)} {selectedAnomaly.unit || ''}
                </Tag>
              </p>
              <p>
                <strong>Expected Range:</strong>{" "}
                {selectedAnomaly.threshold?.min || 'N/A'} - {selectedAnomaly.threshold?.max || 'N/A'}{" "}
                {selectedAnomaly.unit || ''}
              </p>
              <p>
                <strong>Timestamp:</strong> {selectedAnomaly.timestamp}
              </p>
              {selectedAnomaly.sourceFile && (
              <p>
                <strong>Source File:</strong> {selectedAnomaly.sourceFile}
              </p>
              )}
            </div>

            <Divider />

            <div>
              <h4>Correction Notes</h4>
              <TextArea
                rows={4}
                placeholder="Enter correction details, corrected value, and reason...&#10;&#10;Tip: Format as 'Corrected value: 123.45' for automatic extraction"
                value={correctionNotes}
                onChange={(e) => setCorrectionNotes(e.target.value)}
              />
              <p style={{ marginTop: 8, fontSize: 12, color: '#888' }}>
                💡 Your feedback helps improve ML model accuracy
              </p>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};

export default DataQuality;