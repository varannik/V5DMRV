import React, { useEffect, useState } from "react";
import { Card, Spin, Alert, Collapse, Tag, Divider, Typography, Row, Col } from "antd";
import {
  FileTextOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  SafetyOutlined,
  FolderOpenOutlined,
  FileDoneOutlined,
  RightOutlined
} from "@ant-design/icons";

const { Panel } = Collapse;
const { Title, Text } = Typography;

const styles = {
  container: {
    marginTop: '24px',
    background: 'linear-gradient(145deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 252, 250, 0.9) 100%)',
    borderRadius: '24px',
    padding: '32px',
    boxShadow: '0 8px 32px rgba(255, 122, 26, 0.08)',
    border: '1px solid rgba(255, 255, 255, 0.6)',
    backdropFilter: 'blur(20px)',
    fontFamily: "'Plus Jakarta Sans', sans-serif",
  },
  header: {
    marginBottom: '28px',
    paddingBottom: '20px',
    borderBottom: '2px solid rgba(255, 122, 26, 0.15)',
  },
  title: {
    fontSize: '28px',
    fontWeight: '800',
    margin: '0 0 8px 0',
    background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9A4D 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    letterSpacing: '-1px',
  },
  subtitle: {
    color: '#64748b',
    fontSize: '15px',
    fontWeight: '500',
  },
  methodologyBadge: {
    fontSize: '15px',
    fontWeight: '700',
    padding: '10px 20px',
    borderRadius: '14px',
    background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9A4D 100%)',
    color: 'white',
    display: 'inline-flex',
    alignItems: 'center',
    marginBottom: '24px',
    boxShadow: '0 6px 16px rgba(255, 122, 26, 0.25)',
    border: 'none',
  },
  categoryCard: {
    marginBottom: '16px',
    borderRadius: '16px',
    overflow: 'hidden',
    border: '1px solid rgba(255, 255, 255, 0.8)',
    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)',
  },
  categoryHeader: {
    background: 'linear-gradient(135deg, #ffffff 0%, #fffbf8 100%)',
    padding: '18px 24px',
    fontWeight: '700',
    fontSize: '16px',
    color: '#1e293b',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  documentList: {
    padding: '0',
    margin: '0',
    listStyle: 'none',
  },
  documentItem: {
    padding: '14px 24px',
    borderBottom: '1px solid #f8fafc',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    cursor: 'default',
  },
  infoSection: {
    background: 'linear-gradient(145deg, rgba(255, 122, 26, 0.03) 0%, rgba(255, 122, 26, 0.08) 100%)',
    padding: '24px',
    borderRadius: '18px',
    marginTop: '32px',
    border: '1px solid rgba(255, 122, 26, 0.15)',
    backdropFilter: 'blur(10px)',
  },
  infoTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    color: '#FF7A1A',
    fontSize: '16px',
    fontWeight: '700',
    marginBottom: '12px',
  }
};

interface MethodologyDocumentsProps {
  subprojectId?: string;
  methodologyCode?: string;
}

const MethodologyDocuments: React.FC<MethodologyDocumentsProps> = ({
  subprojectId,
  methodologyCode,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requirements, setRequirements] = useState<any>(null);

  useEffect(() => {
    fetchRequirements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [methodologyCode]);

  const fetchRequirements = async () => {
    setLoading(true);
    setError(null);

    try {
      const token = localStorage.getItem('jwttoken');
      const parsedToken = token ? JSON.parse(token) : null;
      
      const methodology = methodologyCode || localStorage.getItem('methodology');
      
      if (!methodology) {
        const errorMsg = 'No methodology code available. Please select a methodology.';
        setError(errorMsg);
        setLoading(false);
        return;
      }
      
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '/api';
      const cleanBaseUrl = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
      const url = `${cleanBaseUrl}/ai/methodology-documents/${methodology}`;

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${parsedToken}`
        }
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setRequirements(data.requirements);
      } else {
        const errorMsg = data.message || 'Failed to fetch methodology documents';
        setError(errorMsg);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load requirements');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={{ textAlign: 'center', padding: '60px 0' }}>
          <Spin size="large" />
          <div style={{ marginTop: '20px', color: '#64748b', fontSize: '16px', fontWeight: '600' }}>
            Loading methodology requirements...
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.container}>
        <Alert
          type="error"
          message="Error Loading Requirements"
          description={error}
          showIcon
          style={{ borderRadius: '12px' }}
        />
      </div>
    );
  }

  if (!requirements) {
    return null;
  }

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <h1 style={styles.title}>
          <FileDoneOutlined style={{ marginRight: '16px' }} />
          Required Documents & Data for Internal Credit Verification
        </h1>
        <p style={styles.subtitle}>
          Comprehensive documentation requirements for carbon credit verification
        </p>
      </div>

      <div style={styles.methodologyBadge}>
        <SafetyOutlined style={{ marginRight: '10px' }} />
        {requirements.methodology_name}
      </div>

      {/* Required Documents Section */}
      {requirements.required_documents && requirements.required_documents.length > 0 && (
        <div style={{ marginBottom: '32px' }}>
          <Title level={4} style={{ color: '#1e293b', marginBottom: '24px', fontWeight: 700, display: 'flex', alignItems: 'center' }}>
            <FolderOpenOutlined style={{ marginRight: '12px', color: '#FF7A1A' }} />
            Required Documents by Category
          </Title>

          <Collapse
            bordered={false}
            expandIcon={({ isActive }) => <RightOutlined rotate={isActive ? 90 : 0} style={{ color: '#FF7A1A' }} />}
            style={{
              background: 'transparent',
            }}
            items={requirements.required_documents.map((category: any, index: number) => ({
              key: String(index),
              label: (
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '12px',
                  fontWeight: '700',
                  fontSize: '16px',
                  color: '#1e293b'
                }}>
                  <FileTextOutlined style={{ color: '#FF7A1A', fontSize: '18px' }} />
                  {category.category}
                  <Tag 
                    style={{ 
                      marginLeft: 'auto', 
                      borderRadius: '20px',
                      padding: '2px 12px',
                      background: 'rgba(255, 122, 26, 0.1)',
                      color: '#FF7A1A',
                      border: '1px solid rgba(255, 122, 26, 0.2)',
                      fontWeight: 600
                    }}
                  >
                    {category.documents.length} documents
                  </Tag>
                </div>
              ),
              style: {
                marginBottom: '16px',
                borderRadius: '16px',
                overflow: 'hidden',
                border: '1px solid rgba(255, 122, 26, 0.1)',
                boxShadow: '0 4px 12px rgba(255, 122, 26, 0.05)',
                background: 'rgba(255, 255, 255, 0.8)',
                backdropFilter: 'blur(10px)',
              },
              children: (
                <ul style={styles.documentList}>
                  {category.documents.map((doc: string, docIndex: number) => (
                    <li
                      key={docIndex}
                      style={styles.documentItem}
                      onMouseEnter={(e: any) => {
                        e.currentTarget.style.background = 'rgba(255, 122, 26, 0.03)';
                        e.currentTarget.style.transform = 'translateX(6px)';
                      }}
                      onMouseLeave={(e: any) => {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.transform = 'translateX(0)';
                      }}
                    >
                      <CheckCircleOutlined style={{ color: '#10b981', fontSize: '16px' }} />
                      <span style={{ color: '#475569', fontWeight: '500', fontSize: '14px' }}>{doc}</span>
                    </li>
                  ))}
                </ul>
              ),
            }))}
          />
        </div>
      )}

      {/* Monitoring & Verification Information */}
      <div style={styles.infoSection}>
        <Row gutter={[24, 24]}>
          <Col xs={24} md={12}>
            <div style={styles.infoTitle}>
              <ClockCircleOutlined />
              Monitoring Frequency
            </div>
            <Text style={{ color: '#475569', fontSize: '14px', lineHeight: '1.6', display: 'block' }}>
              {requirements.monitoring_frequency}
            </Text>
          </Col>
          <Col xs={24} md={12}>
            <div style={styles.infoTitle}>
              <SafetyOutlined />
              Verification Cycle
            </div>
            <Text style={{ color: '#475569', fontSize: '14px', lineHeight: '1.6', display: 'block' }}>
              {requirements.verification_cycle}
            </Text>
          </Col>
        </Row>
      </div>

      <style>{`
        .ant-collapse-header {
          font-weight: 700 !important;
          color: #1e293b !important;
          padding: 18px 24px !important;
          transition: all 0.3s ease !important;
        }

        .ant-collapse-header:hover {
          background: rgba(255, 122, 26, 0.02) !important;
        }

        .ant-collapse-content {
          background: transparent !important;
          border-top: 1px solid rgba(255, 122, 26, 0.1) !important;
        }

        .ant-collapse-content-box {
          padding: 0 !important;
        }

        .ant-collapse > .ant-collapse-item {
          border: none !important;
        }
      `}</style>
    </div>
  );
};

export default MethodologyDocuments;
