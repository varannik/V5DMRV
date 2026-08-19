import React, { useState } from "react";
import { Table, Alert, Button, Modal, Spin, message, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { 
  WarningOutlined, 
  InfoCircleOutlined,
  CloseCircleOutlined,
  BulbOutlined,
  RobotOutlined
} from "@ant-design/icons";

const styles = {
  container: {
    marginTop: '24px',
    background: 'linear-gradient(145deg, #ffffff 0%, #fff8f0 100%)',
    borderRadius: '20px',
    padding: '32px',
    boxShadow: '0 8px 32px rgba(255, 122, 26, 0.12)',
    border: '1px solid rgba(255, 122, 26, 0.15)',
    animation: 'containerFadeIn 0.6s ease-out',
  },
  header: {
    marginBottom: '28px',
    paddingBottom: '20px',
    borderBottom: '3px solid rgba(255, 122, 26, 0.2)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: '26px',
    fontWeight: '800',
    margin: '0 0 28px 0',
    background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 50%, #ffa552 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    letterSpacing: '-0.5px',
  },
  tableWrapper: {
    borderRadius: '16px',
    overflow: 'hidden',
    boxShadow: '0 4px 20px rgba(0, 0, 0, 0.08)',
    border: '1px solid rgba(255, 122, 26, 0.12)',
    background: '#ffffff',
    animation: 'tableSlideUp 0.7s ease-out',
  },
  valueCell: {
    fontFamily: "'SF Mono', 'Monaco', 'Consolas', monospace",
    color: '#ff7a1a',
    fontWeight: '700',
    padding: '10px 14px',
    background: 'linear-gradient(135deg, rgba(255, 122, 26, 0.08) 0%, rgba(255, 122, 26, 0.12) 100%)',
    borderRadius: '8px',
    fontSize: '13px',
    display: 'inline-block',
    border: '1px solid rgba(255, 122, 26, 0.2)',
    whiteSpace: 'nowrap' as const,
  },
  messageCell: {
    color: '#4b5563',
    lineHeight: '1.7',
    fontSize: '14px',
    fontWeight: '500',
  },
  customAlert: {
    borderRadius: '14px',
    marginBottom: '24px',
    border: 'none',
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.1)',
    animation: 'alertSlideDown 0.5s ease-out',
    padding: '16px 20px',
    fontSize: '15px',
    fontWeight: '600',
  },
  indexCell: {
    fontWeight: '700',
    color: '#9ca3af',
    fontSize: '14px',
    fontFamily: "'SF Mono', monospace",
  },
  parameterCell: {
    fontWeight: '600',
    color: '#1f2937',
    fontSize: '14px',
  },
};

const keyframes = `
  @keyframes containerFadeIn {
    from {
      opacity: 0;
      transform: translateY(30px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  
  @keyframes tableSlideUp {
    from {
      opacity: 0;
      transform: translateY(25px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  
  @keyframes alertSlideDown {
    from {
      opacity: 0;
      transform: translateY(-15px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  
  @keyframes rowFadeIn {
    from {
      opacity: 0;
      transform: translateX(-10px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }
  
  @keyframes pulse {
    0%, 100% {
      transform: scale(1);
    }
    50% {
      transform: scale(1.05);
    }
  }
`;

export interface ValidationError {
  row?: number;
  severity: "ERROR" | "WARNING" | "INFO" | string;
  parameter: string;
  value?: string;
  message: string;
}

export interface ValidationSummary {
  errors: ValidationError[];
  warnings: ValidationError[];
}

interface ValidationErrorsProps {
  data?: ValidationSummary;
}

const ValidationErrors: React.FC<ValidationErrorsProps> = ({ data }) => {
  const errors = data?.errors || [];
  const warnings = data?.warnings || [];
  
  // Add state for pagination
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  
  // AI Recommendation States
  const [aiModalVisible, setAiModalVisible] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [selectedError, setSelectedError] = useState<any>(null);
  const [aiRecommendation, setAiRecommendation] = useState<string>('');

  const combinedData = [...errors, ...warnings].map((item, index) => ({
    ...item,
    key: index,
  }));

  // Handle AI Recommendation Request
  const handleGetAIRecommendation = async (error: any) => {
    setSelectedError(error);
    setAiModalVisible(true);
    setAiLoading(true);
    setAiRecommendation('');

    try {
      const token = localStorage.getItem('jwttoken');
      const parsedToken = token ? JSON.parse(token) : null;
      
      // Extract parameter and message from the error object
      const parameter = error.parameter || error.PARAMETER || 'Unknown Parameter';
      const value = error.value || error.VALUE || error.Column || '';
      const errorMessage = error.message || error.MESSAGE || error.Message || 'No message provided';
      const severity = error.severity || error.SEVERITY || 'ERROR';
      
      console.log('🤖 Requesting AI recommendation for:', {
        severity,
        parameter,
        value,
        message: errorMessage
      });
      
      // Validate required fields
      if (!errorMessage || errorMessage === 'No message provided') {
        setAiRecommendation('Error: Unable to generate recommendation without error details.');
        setAiLoading(false);
        return;
      }
      
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '/api';
      const cleanBaseUrl = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
      
      const response = await fetch(`${cleanBaseUrl}/ai/recommendation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${parsedToken}`
        },
        body: JSON.stringify({
          severity: severity,
          parameter: parameter,
          value: value,
          message: errorMessage
        })
      });

      const data = await response.json();
      console.log('🤖 AI Response:', data);

      if (response.ok && data.success) {
        setAiRecommendation(data.recommendation);
        console.log('✅ AI Recommendation loaded successfully');
      } else {
        const errorMsg = data.message || data.error || 'Failed to generate AI recommendation';
        console.error('❌ AI Error:', errorMsg);
        setAiRecommendation(`Error: ${errorMsg}`);
      }
    } catch (error: any) {
      console.error('❌ AI Recommendation Error:', error);
      const errorMsg = error.message || 'Failed to connect to AI service';
      setAiRecommendation(`Error: ${errorMsg}. Please check the console for details.`);
    } finally {
      setAiLoading(false);
    }
  };

  const handleCloseAIModal = () => {
    setAiModalVisible(false);
    setSelectedError(null);
    setAiRecommendation('');
  };

  const renderSeverity = (severity: string) => {
    // Normalize severity to uppercase for comparison
    const normalizedSeverity = String(severity).toUpperCase().trim();
    
    console.log('Original severity:', severity, 'Normalized:', normalizedSeverity); // Debug log
    
    // Define colors with explicit checks
    let backgroundColor = '#6b7280'; // default gray
    let textColor = '#ffffff';
    let boxShadow = '0 4px 12px rgba(107, 114, 128, 0.3)';
    let icon = null;
  
    if (normalizedSeverity === 'ERROR') {
      backgroundColor = '#ef4444'; // RED
      textColor = '#ffffff';
      boxShadow = '0 4px 12px rgba(239, 68, 68, 0.4)';
      icon = <CloseCircleOutlined style={{ fontSize: '14px' }} />;
    } else if (normalizedSeverity === 'WARNING') {
      backgroundColor = '#fbbf24'; // YELLOW
      textColor = '#ffffff';
      boxShadow = '0 4px 12px rgba(251, 191, 36, 0.4)';
      icon = <WarningOutlined style={{ fontSize: '14px' }} />;
    } else if (normalizedSeverity === 'INFO') {
      backgroundColor = '#3b82f6'; // BLUE
      textColor = '#ffffff';
      boxShadow = '0 4px 12px rgba(59, 130, 246, 0.4)';
      icon = <InfoCircleOutlined style={{ fontSize: '14px' }} />;
    }
  
    return (
      <span 
        style={{
          padding: '8px 16px',
          borderRadius: '24px',
          fontSize: '12px',
          fontWeight: '700',
          textAlign: 'center',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          minWidth: '100px',
          backgroundColor: backgroundColor,
          color: textColor,
          boxShadow: boxShadow,
          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
          textTransform: 'uppercase',
          letterSpacing: '0.8px',
          cursor: 'default',
        }}
        className="severity-badge"
      >
        {icon}
        {normalizedSeverity}
      </span>
    );
  };

  const columns: ColumnsType<ValidationError> = [
    {
      title: "#",
      key: "index",
      render: (_text, _record, index) => (
        <span style={styles.indexCell}>{String(index + 1).padStart(2, '0')}</span>
      ),
      width: 70,
      align: 'center',
    },
    {
      title: "SEVERITY",
      dataIndex: "severity",
      key: "severity",
      width: 160,
      align: 'center',
      render: (severity: string) => renderSeverity(severity),
    },
    {
      title: "PARAMETER",
      dataIndex: "parameter",
      key: "parameter",
      width: 200,
      render: (text) => <span style={styles.parameterCell}>{text}</span>,
    },
    {
      title: "VALUE",
      dataIndex: "value",
      key: "value",
      width: 180,
      align: 'center',
      render: (value?: string) => (
        value ? <span style={styles.valueCell}>{value}</span> : <span style={{ color: '#d1d5db' }}>—</span>
      ),
    },
    {
      title: "MESSAGE",
      dataIndex: "message",
      key: "message",
      render: (message: string) => (
        <span style={styles.messageCell}>{message}</span>
      ),
    },
    {
      title: "AI SUGGESTIONS",
      key: "ai_suggestions",
      width: 160,
      align: 'center',
      render: (_: any, record: any) => (
        <Tooltip title="Get AI-powered recommendations">
          <Button
            type="primary"
            icon={<BulbOutlined />}
            onClick={() => handleGetAIRecommendation(record)}
            style={{
              background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
              border: 'none',
              borderRadius: '8px',
              fontWeight: '600',
              boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
            size="small"
          >
            AI Suggest
          </Button>
        </Tooltip>
      ),
    },
  ];

  return (
    <>
      <style>{keyframes}</style>
      <div style={styles.container}>
        <div style={styles.header}>
          <h1 style={styles.title}>Validation Errors & Warnings</h1>
        </div>

        {errors.length > 0 || warnings.length > 0 ? (
          <Alert
            message={
              <span style={{ fontSize: '15px', fontWeight: '600' }}>
                {errors.length} Error{errors.length !== 1 ? 's' : ''} • {warnings.length} Warning{warnings.length !== 1 ? 's' : ''}
              </span>
            }
            type={errors.length > 0 ? "error" : "warning"}
            showIcon
            style={styles.customAlert}
          />
        ) : (
          <Alert
            message={<span style={{ fontSize: '15px', fontWeight: '600' }}>✓ No validation issues found</span>}
            type="success"
            showIcon
            style={styles.customAlert}
          />
        )}

        <div style={styles.tableWrapper}>
          <Table
            columns={columns}
            dataSource={combinedData}
            size="middle"
            scroll={{ x: 900 }}
            pagination={{
              current: currentPage,
              pageSize: pageSize,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50', '100'],
              showTotal: (total) => `Total ${total} items`,
              style: { padding: '16px 20px', fontWeight: '600' },
              onChange: (page, newPageSize) => {
                setCurrentPage(page);
                if (newPageSize && newPageSize !== pageSize) {
                  setPageSize(newPageSize);
                  setCurrentPage(1); // Reset to first page when page size changes
                }
              },
            }}
            rowClassName={(_, index) => `table-row table-row-${index % 2 === 0 ? 'even' : 'odd'}`}
          />
        </div>
      </div>

      {/* AI Recommendation Modal */}
      <Modal
        title={null}
        open={aiModalVisible}
        onCancel={handleCloseAIModal}
        footer={null}
        width={800}
        style={{ top: 20 }}
        styles={{
          body: { padding: 0 }
        }}
      >
        {/* Modern Header */}
        <div style={{
          background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%)',
          padding: '32px',
          borderRadius: '12px 12px 0 0',
          position: 'relative',
          overflow: 'hidden'
        }}>
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23ffffff\' fill-opacity=\'0.05\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")',
            opacity: 0.3
          }}></div>
          
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
              <div style={{
                width: '56px',
                height: '56px',
                borderRadius: '16px',
                background: 'rgba(255, 255, 255, 0.2)',
                backdropFilter: 'blur(10px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '28px'
              }}>
                🤖
              </div>
              <div>
                <div style={{ 
                  fontSize: '24px', 
                  fontWeight: '700', 
                  color: '#ffffff',
                  marginBottom: '4px',
                  letterSpacing: '-0.5px'
                }}>
                  AI-Powered Recommendation
                </div>
                <div style={{ 
                  fontSize: '14px', 
                  color: 'rgba(255, 255, 255, 0.9)',
                  fontWeight: '500'
                }}>
                  Intelligent insights for data quality improvement
                </div>
              </div>
            </div>
          </div>
        </div>

        {selectedError && (
          <div style={{ padding: '32px' }}>
            {/* Issue Details Card */}
            <div style={{ 
              background: 'linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%)', 
              padding: '24px', 
              borderRadius: '16px',
              marginBottom: '24px',
              border: '1px solid #dee2e6',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)'
            }}>
              <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{
                  width: '4px',
                  height: '20px',
                  background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%)',
                  borderRadius: '2px'
                }}></div>
                <strong style={{ 
                  color: '#495057', 
                  fontSize: '14px', 
                  textTransform: 'uppercase', 
                  letterSpacing: '0.5px',
                  fontWeight: '700'
                }}>
                  Issue Details
                </strong>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ color: '#6c757d', fontWeight: '600', minWidth: '80px', fontSize: '13px' }}>Severity:</span>
                  {renderSeverity(selectedError.severity || selectedError.SEVERITY || 'ERROR')}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <span style={{ color: '#6c757d', fontWeight: '600', minWidth: '80px', fontSize: '13px' }}>Parameter:</span>
                  <span style={{ 
                    color: '#212529', 
                    fontWeight: '700',
                    fontFamily: "'SF Mono', monospace",
                    background: '#ffffff',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    border: '1px solid #dee2e6'
                  }}>
                    {selectedError.parameter || selectedError.PARAMETER || 'N/A'}
                  </span>
                </div>
                {(selectedError.value || selectedError.VALUE) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ color: '#6c757d', fontWeight: '600', minWidth: '80px', fontSize: '13px' }}>Value:</span>
                    <span style={{ 
                      color: '#dc3545', 
                      fontWeight: '700',
                      fontFamily: "'SF Mono', monospace",
                      background: '#ffffff',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      border: '1px solid #fee'
                    }}>
                      {selectedError.value || selectedError.VALUE}
                    </span>
                  </div>
                )}
                <div style={{ display: 'flex', gap: '12px', paddingTop: '8px', borderTop: '1px solid #dee2e6' }}>
                  <span style={{ color: '#6c757d', fontWeight: '600', minWidth: '80px', fontSize: '13px' }}>Message:</span>
                  <span style={{ color: '#495057', lineHeight: '1.6', fontSize: '14px' }}>
                    {selectedError.message || selectedError.MESSAGE || selectedError.Message}
                  </span>
                </div>
              </div>
            </div>

            {/* AI Recommendation Card */}
            <div style={{ 
              background: 'linear-gradient(135deg, #fff8f0 0%, #ffe8d9 100%)', 
              padding: '24px', 
              borderRadius: '16px',
              border: '2px solid #ffb088',
              boxShadow: '0 4px 16px rgba(255, 107, 53, 0.15)',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{
                position: 'absolute',
                top: -20,
                right: -20,
                width: '100px',
                height: '100px',
                background: 'radial-gradient(circle, rgba(255,255,255,0.3) 0%, transparent 70%)',
                borderRadius: '50%'
              }}></div>
              
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '12px',
                marginBottom: '20px',
                position: 'relative',
                zIndex: 1
              }}>
                <div style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 12px rgba(255, 107, 53, 0.3)'
                }}>
                  <BulbOutlined style={{ fontSize: '20px', color: '#ffffff' }} />
                </div>
                <strong style={{ 
                  color: '#c2410c', 
                  fontSize: '18px',
                  fontWeight: '700',
                  letterSpacing: '-0.3px'
                }}>
                  AI Recommendation
                </strong>
              </div>
              
              {aiLoading ? (
                <div style={{ textAlign: 'center', padding: '48px 0' }}>
                  <Spin size="large" />
                  <div style={{ 
                    marginTop: '20px', 
                    color: '#ea580c', 
                    fontWeight: '600',
                    fontSize: '15px',
                    animation: 'pulse 1.5s ease-in-out infinite'
                  }}>
                    Analyzing your data quality issue...
                  </div>
                </div>
              ) : (
                <div style={{ 
                  color: '#374151', 
                  lineHeight: '1.8',
                  fontSize: '15px',
                  whiteSpace: 'pre-wrap',
                  background: '#ffffff',
                  padding: '20px',
                  borderRadius: '12px',
                  border: '1px solid #fed7aa',
                  position: 'relative',
                  zIndex: 1
                }}>
                  {aiRecommendation || 'No recommendation available'}
                </div>
              )}
            </div>

            {/* Action Button */}
            <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end' }}>
              <Button 
                type="primary" 
                size="large"
                onClick={handleCloseAIModal}
                style={{
                  background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%)',
                  border: 'none',
                  borderRadius: '10px',
                  fontWeight: '600',
                  height: '44px',
                  padding: '0 32px',
                  boxShadow: '0 4px 12px rgba(255, 107, 53, 0.3)',
                  fontSize: '15px'
                }}
              >
                Got it, thanks!
              </Button>
            </div>
          </div>
        )}
      </Modal>
      
      <style>{`
        @keyframes pulse {
          0%, 100% {
            opacity: 1;
          }
          50% {
            opacity: 0.6;
          }
        }
        
        .table-row {
          animation: rowFadeIn 0.4s ease-out;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        }
        
        .table-row-even {
          background: #ffffff;
        }
        
        .table-row-odd {
          background: linear-gradient(135deg, #fefefe 0%, #fff9f5 100%);
        }
        
        .table-row:hover {
          background: linear-gradient(135deg, rgba(255, 122, 26, 0.06) 0%, rgba(255, 122, 26, 0.1) 100%) !important;
          transform: translateX(4px) scale(1.005);
          box-shadow: 0 4px 16px rgba(255, 122, 26, 0.15);
          border-left: 4px solid #ff7a1a;
        }
        
        .ant-table-thead > tr > th {
          background: linear-gradient(135deg, #ff6b35 0%, #ff8c42 100%) !important;
          color: white !important;
          font-weight: 800 !important;
          border: none !important;
          padding: 18px 16px !important;
          font-size: 12px !important;
          text-transform: uppercase;
          letter-spacing: 1.2px;
          text-align: center !important;
          box-shadow: inset 0 -3px 8px rgba(0, 0, 0, 0.15);
        }
        
        .ant-table-tbody > tr > td {
          border-bottom: 1px solid rgba(255, 122, 26, 0.08) !important;
          padding: 16px !important;
          vertical-align: middle !important;
        }
        
        .ant-table {
          border-radius: 16px;
          overflow: hidden;
        }
        
        .ant-table-container {
          border-radius: 16px;
        }
        
        .severity-badge:hover {
          animation: pulse 0.6s ease-in-out;
          transform: scale(1.05);
        }
        
        .ant-pagination-item-active {
          border-color: #ff7a1a !important;
          background: linear-gradient(135deg, #ff7a1a 0%, #ff9a4d 100%) !important;
        }
        
        .ant-pagination-item-active a {
          color: white !important;
        }
        
        .ant-pagination-item:hover {
          border-color: #ff7a1a !important;
        }
        
        .ant-pagination-item:hover a {
          color: #ff7a1a !important;
        }
      `}</style>
    </>
  );
};

export default ValidationErrors;