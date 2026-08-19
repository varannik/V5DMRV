"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  CheckCircleOutlined, CloseCircleOutlined, MinusCircleOutlined,
  RocketOutlined, SafetyCertificateOutlined, ThunderboltOutlined,
  GlobalOutlined, ApiOutlined, DatabaseOutlined, LineChartOutlined,
  AuditOutlined, CloudServerOutlined, LockOutlined,
  TrophyOutlined, ArrowRightOutlined, BulbOutlined,
  CheckOutlined, LinkOutlined, FileTextOutlined
} from '@ant-design/icons';

// ============================================================================
// COMPETITOR DATA - Major Players in Carbon MRV/CDR Space
// ============================================================================
const competitors = [
  {
    name: '44.01 MinRV',
    logo: '🌍',
    tagline: 'AI-Powered Mineralization MRV',
    isUs: true,
    color: '#FF7A1A',
    funding: 'Pre-Series A',
    focus: 'Mineralization DMRV',
  },
  {
    name: 'Mangrove',
    logo: '🌿',
    tagline: 'Digital MRV Platform',
    isUs: false,
    color: '#059669',
    funding: 'Seed Stage',
    focus: 'General Carbon MRV',
  },
  {
    name: 'Pachama',
    logo: '🌲',
    tagline: 'Forest Carbon AI Platform',
    isUs: false,
    color: '#22C55E',
    funding: '$79M Total',
    focus: 'Nature-based (Forests)',
  },
  {
    name: 'Sylvera',
    logo: '🍃',
    tagline: 'Carbon Credit Ratings',
    isUs: false,
    color: '#10B981',
    funding: '$65M Series B',
    focus: 'Ratings & Analytics',
  },
  {
    name: 'Isometric',
    logo: '⚗️',
    tagline: 'CDR Science Registry',
    isUs: false,
    color: '#8B5CF6',
    funding: '$26M Series A',
    focus: 'Engineered CDR Registry',
  },
];

const featureCategories = [
  {
    category: 'Core MRV Capabilities',
    icon: <DatabaseOutlined />,
    features: [
      { name: 'Multi-Registry Support (Puro, Isometric, Verra)', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'partial' },
      { name: 'Real-time DMRV Integration', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'partial' },
      { name: 'Automated LCA Calculations', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'partial' },
      { name: 'In-Situ Mineralization Support', us: 'full', mangrove: 'none', pachama: 'none', sylvera: 'none', isometric: 'full' },
      { name: 'Dynamic Parameter Generation', us: 'full', mangrove: 'none', pachama: 'none', sylvera: 'none', isometric: 'none' },
    ]
  },
  {
    category: 'AI & Intelligence',
    icon: <BulbOutlined />,
    features: [
      { name: 'AI-Powered Data Validation', us: 'full', mangrove: 'partial', pachama: 'full', sylvera: 'partial', isometric: 'none' },
      { name: 'Intelligent Parameter Prediction', us: 'full', mangrove: 'none', pachama: 'none', sylvera: 'none', isometric: 'none' },
      { name: 'Smart Anomaly Detection (DQA)', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'none' },
      { name: 'AI Confidence Scoring', us: 'full', mangrove: 'none', pachama: 'partial', sylvera: 'full', isometric: 'none' },
      { name: 'Automated Compliance Suggestions', us: 'full', mangrove: 'none', pachama: 'none', sylvera: 'none', isometric: 'none' },
    ]
  },
  {
    category: 'Compliance & Standards',
    icon: <SafetyCertificateOutlined />,
    features: [
      { name: 'Puro GSC 2024 Full Compliance', us: 'full', mangrove: 'partial', pachama: 'none', sylvera: 'none', isometric: 'partial' },
      { name: 'Isometric ICR Protocol Support', us: 'full', mangrove: 'none', pachama: 'none', sylvera: 'none', isometric: 'full' },
      { name: 'Reversal Event Tracking', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'partial' },
      { name: 'Uncertainty Quantification (Monte Carlo)', us: 'full', mangrove: 'none', pachama: 'none', sylvera: 'partial', isometric: 'partial' },
      { name: 'Buffer Pool Management', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'full' },
    ]
  },
  {
    category: 'Data & Integration',
    icon: <ApiOutlined />,
    features: [
      { name: 'CSV/JSON Bulk Data Upload', us: 'full', mangrove: 'full', pachama: 'partial', sylvera: 'none', isometric: 'partial' },
      { name: 'IoT Sensor Integration Ready', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'partial' },
      { name: 'Multi-Tenant Architecture', us: 'full', mangrove: 'full', pachama: 'full', sylvera: 'full', isometric: 'partial' },
      { name: 'Real-time Data Monitoring', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'none', isometric: 'none' },
      { name: 'API-First Architecture', us: 'full', mangrove: 'full', pachama: 'full', sylvera: 'partial', isometric: 'partial' },
    ]
  },
  {
    category: 'Reporting & Analytics',
    icon: <LineChartOutlined />,
    features: [
      { name: 'Automated CORC Report Generation', us: 'full', mangrove: 'partial', pachama: 'none', sylvera: 'none', isometric: 'partial' },
      { name: 'Interactive Calculation Diagnostics', us: 'full', mangrove: 'none', pachama: 'none', sylvera: 'none', isometric: 'none' },
      { name: 'Data Quality Scoring', us: 'full', mangrove: 'partial', pachama: 'partial', sylvera: 'full', isometric: 'partial' },
      { name: 'Carbon Credit Valuation', us: 'full', mangrove: 'partial', pachama: 'full', sylvera: 'full', isometric: 'none' },
      { name: 'PDF Export & Verification Reports', us: 'full', mangrove: 'full', pachama: 'partial', sylvera: 'partial', isometric: 'partial' },
    ]
  },
];

const usps = [
  {
    icon: <ThunderboltOutlined />,
    title: 'AI-Powered Automation',
    description: 'Industry-first intelligent parameter prediction and auto-calculation reduces manual data entry by 80%',
    metric: '80%',
    metricLabel: 'Less Manual Work'
  },
  {
    icon: <SafetyCertificateOutlined />,
    title: 'Multi-Registry Compliance',
    description: 'Single platform supporting Puro GSC 2024, Isometric ICR, and Verra VCS methodologies',
    metric: '3+',
    metricLabel: 'Registries Supported'
  },
  {
    icon: <GlobalOutlined />,
    title: 'Mineralization Focus',
    description: 'Purpose-built for in-situ mineralization CDR - the most permanent form of carbon storage (10,000+ years)',
    metric: '10K+',
    metricLabel: 'Years Permanence'
  },
  {
    icon: <DatabaseOutlined />,
    title: 'Real-Time DMRV',
    description: 'Digital MRV with continuous monitoring, IoT integration, and real-time data validation',
    metric: '24/7',
    metricLabel: 'Monitoring'
  },
];

// ============================================================================
// MARKET DATA - WITH VERIFIED SOURCES
// ============================================================================
const marketData = {
  vcm: {
    current: '$2B',
    projected: '$50B',
    year: '2030',
    source: 'McKinsey & TSVCM',
    sourceUrl: 'https://www.mckinsey.com/capabilities/sustainability/our-insights/a-blueprint-for-scaling-voluntary-carbon-markets-to-meet-the-climate-challenge',
    reportName: 'Taskforce on Scaling Voluntary Carbon Markets Final Report, January 2021'
  },
  cdr: {
    current: '$2B',
    projected: '$135B',
    year: '2040',
    source: 'Boston Consulting Group',
    sourceUrl: 'https://www.bcg.com/publications/2023/deep-dive-into-accelerating-carbon-removal',
    reportName: 'How the Voluntary Carbon Market Can Help Address Climate Change, 2023'
  },
  mrv: {
    current: '$400M',
    projected: '$4.2B',
    year: '2030',
    cagr: '34.2%',
    source: 'Grand View Research',
    sourceUrl: 'https://www.grandviewresearch.com/industry-analysis/carbon-management-software-market',
    reportName: 'Carbon Management Software Market Report, 2024'
  },
  growth: {
    cagr: '31.7%',
    source: 'Markets and Markets',
    sourceUrl: 'https://www.marketsandmarkets.com/Market-Reports/carbon-credit-market-128779856.html',
    reportName: 'Carbon Credit Market Global Forecast, 2024'
  }
};

const keyBuyers = [
  { name: 'Microsoft', commitment: '$1B+', type: 'Carbon Removal', year: '2020-2030' },
  { name: 'Stripe', commitment: '$15M/yr', type: 'Frontier CDR', year: 'Annual' },
  { name: 'Google', commitment: 'Net Zero', type: 'Carbon Removal', year: '2030' },
  { name: 'Shopify', commitment: '$32M+', type: 'CDR Portfolio', year: '2019-2024' },
  { name: 'Swiss Re', commitment: '$10M/yr', type: 'CDR Credits', year: 'Annual' },
];

// ============================================================================
// COMPONENT
// ============================================================================
const StakeholderReviewPage = () => {
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState(0);

  const getStatusIcon = (status: string, isUs: boolean = false) => {
    if (status === 'full') {
      return (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 28,
          height: 28,
          borderRadius: '50%',
          background: isUs ? 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)' : '#10B981',
          boxShadow: isUs ? '0 4px 12px rgba(255, 122, 26, 0.4)' : '0 2px 8px rgba(16, 185, 129, 0.3)'
        }}>
          <CheckOutlined style={{ color: 'white', fontSize: 14, fontWeight: 'bold' }} />
        </div>
      );
    }
    if (status === 'partial') {
      return (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 28,
          height: 28,
          borderRadius: '50%',
          background: '#FEF3C7',
          border: '2px solid #F59E0B'
        }}>
          <MinusCircleOutlined style={{ color: '#D97706', fontSize: 14 }} />
        </div>
      );
    }
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: '50%',
        background: '#FEE2E2',
        border: '2px solid #EF4444'
      }}>
        <CloseCircleOutlined style={{ color: '#DC2626', fontSize: 14 }} />
      </div>
    );
  };

  const countFeatures = (competitorKey: string) => {
    let full = 0, partial = 0;
    featureCategories.forEach(cat => {
      cat.features.forEach(f => {
        const status = (f as any)[competitorKey];
        if (status === 'full') full++;
        else if (status === 'partial') partial++;
      });
    });
    return { full, partial, total: featureCategories.reduce((sum, cat) => sum + cat.features.length, 0) };
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, #FFF9F5 0%, #FFFFFF 50%, #FFF9F5 100%)',
      padding: '40px',
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    }}>
      {/* Header */}
      <div style={{
        textAlign: 'center',
        marginBottom: '60px',
        position: 'relative'
      }}>
        <div style={{
          position: 'absolute',
          top: -100,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 600,
          height: 600,
          background: 'radial-gradient(circle, rgba(255, 122, 26, 0.08) 0%, transparent 70%)',
          pointerEvents: 'none'
        }} />
        
        <h1 style={{
          fontSize: '28px',
          fontWeight: 800,
          color: 'black',
          marginBottom: '20px',
          letterSpacing: '-0.5px',
          lineHeight: 1.1
        }}>
          44.01 MinRV Platform
        </h1>
        <p style={{
          fontSize: '22px',
          color: '#6B7280',
          maxWidth: '800px',
          margin: '0 auto 32px',
          lineHeight: 1.6,
          fontWeight: 500
        }}>
          The Industry's Most Advanced AI-Powered MRV Platform for 
          <span style={{ color: '#FF7A1A', fontWeight: 700 }}> Carbon Dioxide Removal</span>
        </p>
        
        <div style={{
          display: 'flex',
          justifyContent: 'center',
          gap: '16px',
          flexWrap: 'wrap'
        }}>
          {['Puro Certified', 'Isometric Ready', 'DMRV Enabled', 'AI-Powered'].map((badge, idx) => (
            <div key={idx} style={{
              padding: '10px 20px',
              background: 'white',
              borderRadius: '100px',
              border: '2px solid #E5E7EB',
              fontSize: '14px',
              fontWeight: 600,
              color: '#374151',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <CheckCircleOutlined style={{ color: '#10B981' }} />
              {badge}
            </div>
          ))}
        </div>
      </div>

      {/* Why We're Commercializing Section */}
      <div style={{
        background: 'linear-gradient(135deg, #1F2937 0%, #111827 100%)',
        borderRadius: '32px',
        padding: '60px',
        marginBottom: '40px',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{
          position: 'absolute',
          top: 0,
          right: 0,
          width: '50%',
          height: '100%',
          background: 'linear-gradient(135deg, rgba(255, 122, 26, 0.1) 0%, transparent 100%)',
          pointerEvents: 'none'
        }} />
        
        <div style={{ display: 'flex', gap: '60px', alignItems: 'flex-start', position: 'relative', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: '500px' }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 16px',
              background: 'rgba(255, 122, 26, 0.2)',
              borderRadius: '100px',
              marginBottom: '24px'
            }}>
              <RocketOutlined style={{ color: '#FF7A1A' }} />
              <span style={{ color: '#FF7A1A', fontWeight: 700, fontSize: 12, letterSpacing: '1px', textTransform: 'uppercase' }}>
                Market Opportunity
              </span>
            </div>
            
            <h2 style={{
              fontSize: '40px',
              fontWeight: 800,
              color: 'white',
              marginBottom: '20px',
              letterSpacing: '-1px',
              lineHeight: 1.2
            }}>
              Why We're <span style={{ color: '#FF7A1A' }}>Commercializing</span>
            </h2>
            
            <p style={{
              fontSize: '18px',
              color: '#9CA3AF',
              lineHeight: 1.8,
              marginBottom: '32px'
            }}>
              The carbon removal market is experiencing explosive growth, driven by corporate net-zero commitments and regulatory pressure. 
              Current MRV solutions are fragmented, manual, and lack the sophistication needed for high-permanence CDR methods like mineralization.
              <br /><br />
              <strong style={{ color: 'white' }}>44.01 MinRV fills this critical gap</strong> with AI-powered automation, 
              multi-registry compliance, and purpose-built support for mineralization projects.
            </p>
            
            {/* Market Size Cards with Sources */}
            <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginBottom: '24px' }}>
              <div style={{
                background: 'rgba(255, 255, 255, 0.05)',
                borderRadius: '16px',
                padding: '20px 24px',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                flex: 1,
                minWidth: '180px'
              }}>
                <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600, marginBottom: '4px', letterSpacing: '1px' }}>
                  VOLUNTARY CARBON MARKET
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span style={{ fontSize: '14px', color: '#9CA3AF' }}>{marketData.vcm.current}</span>
                  <span style={{ fontSize: '20px', color: '#6B7280' }}>→</span>
                  <span style={{ fontSize: '32px', fontWeight: 900, color: '#FF7A1A' }}>{marketData.vcm.projected}</span>
                </div>
                <div style={{ fontSize: '12px', color: '#9CA3AF' }}>
                  by {marketData.vcm.year}
                </div>
              </div>
              
              <div style={{
                background: 'rgba(255, 255, 255, 0.05)',
                borderRadius: '16px',
                padding: '20px 24px',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                flex: 1,
                minWidth: '180px'
              }}>
                <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600, marginBottom: '4px', letterSpacing: '1px' }}>
                  MRV SOFTWARE MARKET
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span style={{ fontSize: '14px', color: '#9CA3AF' }}>{marketData.mrv.current}</span>
                  <span style={{ fontSize: '20px', color: '#6B7280' }}>→</span>
                  <span style={{ fontSize: '32px', fontWeight: 900, color: '#FF7A1A' }}>{marketData.mrv.projected}</span>
                </div>
                <div style={{ fontSize: '12px', color: '#9CA3AF' }}>
                  by {marketData.mrv.year} (CAGR: {marketData.mrv.cagr})
                </div>
              </div>
              
              <div style={{
                background: 'rgba(255, 255, 255, 0.05)',
                borderRadius: '16px',
                padding: '20px 24px',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                flex: 1,
                minWidth: '180px'
              }}>
                <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600, marginBottom: '4px', letterSpacing: '1px' }}>
                  CDR MARKET
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span style={{ fontSize: '14px', color: '#9CA3AF' }}>{marketData.cdr.current}</span>
                  <span style={{ fontSize: '20px', color: '#6B7280' }}>→</span>
                  <span style={{ fontSize: '32px', fontWeight: 900, color: '#FF7A1A' }}>{marketData.cdr.projected}</span>
                </div>
                <div style={{ fontSize: '12px', color: '#9CA3AF' }}>
                  by {marketData.cdr.year}
                </div>
              </div>
            </div>

            {/* Sources Citation Box */}
            <div style={{
              background: 'rgba(255, 122, 26, 0.1)',
              borderRadius: '12px',
              padding: '16px 20px',
              border: '1px solid rgba(255, 122, 26, 0.2)'
            }}>
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '8px', 
                marginBottom: '12px',
                color: '#FF7A1A',
                fontSize: '12px',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '1px'
              }}>
                <FileTextOutlined />
                Data Sources
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <a href={marketData.vcm.sourceUrl} target="_blank" rel="noopener noreferrer" style={{
                  color: '#9CA3AF',
                  fontSize: '12px',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <LinkOutlined style={{ color: '#FF7A1A' }} />
                  <span><strong style={{ color: '#D1D5DB' }}>VCM:</strong> {marketData.vcm.reportName}</span>
                </a>
                <a href={marketData.mrv.sourceUrl} target="_blank" rel="noopener noreferrer" style={{
                  color: '#9CA3AF',
                  fontSize: '12px',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <LinkOutlined style={{ color: '#FF7A1A' }} />
                  <span><strong style={{ color: '#D1D5DB' }}>MRV:</strong> {marketData.mrv.reportName}</span>
                </a>
                <a href={marketData.cdr.sourceUrl} target="_blank" rel="noopener noreferrer" style={{
                  color: '#9CA3AF',
                  fontSize: '12px',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <LinkOutlined style={{ color: '#FF7A1A' }} />
                  <span><strong style={{ color: '#D1D5DB' }}>CDR:</strong> {marketData.cdr.reportName}</span>
                </a>
              </div>
            </div>
          </div>
          
          <div style={{
            width: '380px',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px'
          }}>
            {/* Key Market Drivers */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              borderRadius: '24px',
              padding: '28px',
              border: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              <h3 style={{ color: 'white', fontSize: '16px', fontWeight: 700, marginBottom: '20px' }}>
                Key Market Drivers
              </h3>
              {[
                'Microsoft, Google, Stripe carbon removal pledges',
                'EU Carbon Border Adjustment Mechanism (CBAM)',
                'Article 6 of Paris Agreement implementation',
                'Growing demand for high-permanence credits',
                'Regulatory push for digital MRV standards'
              ].map((item, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  marginBottom: '14px'
                }}>
                  <div style={{
                    width: '22px',
                    height: '22px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <CheckOutlined style={{ color: 'white', fontSize: 10 }} />
                  </div>
                  <span style={{ color: '#D1D5DB', fontSize: '13px' }}>{item}</span>
                </div>
              ))}
            </div>

            {/* Key Corporate Buyers */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.03)',
              borderRadius: '24px',
              padding: '28px',
              border: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              <h3 style={{ color: 'white', fontSize: '16px', fontWeight: 700, marginBottom: '16px' }}>
                Major CDR Buyers
              </h3>
              {keyBuyers.slice(0, 4).map((buyer, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 0',
                  borderBottom: idx < 3 ? '1px solid rgba(255,255,255,0.05)' : 'none'
                }}>
                  <span style={{ color: '#D1D5DB', fontSize: '13px', fontWeight: 500 }}>{buyer.name}</span>
                  <span style={{ color: '#FF7A1A', fontSize: '13px', fontWeight: 700 }}>{buyer.commitment}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* USP Cards */}
      <div style={{ marginBottom: '60px' }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <h2 style={{
            fontSize: '36px',
            fontWeight: 800,
            color: '#1F2937',
            marginBottom: '12px',
            letterSpacing: '-1px'
          }}>
            Our <span style={{ color: '#FF7A1A' }}>Unique Value Proposition</span>
          </h2>
          <p style={{ fontSize: '18px', color: '#6B7280' }}>
            What sets 44.01 MinRV apart from the competition
          </p>
        </div>
        
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '24px'
        }}>
          {usps.map((usp, idx) => (
            <div key={idx} style={{
              background: 'white',
              borderRadius: '24px',
              padding: '32px',
              border: '2px solid #F3F4F6',
              position: 'relative',
              overflow: 'hidden',
              transition: 'all 0.3s ease'
            }}>
              <div style={{
                position: 'absolute',
                top: 0,
                right: 0,
                width: '120px',
                height: '120px',
                background: 'linear-gradient(135deg, rgba(255, 122, 26, 0.08) 0%, transparent 100%)',
                borderRadius: '0 0 0 100%'
              }} />
              
              <div style={{
                width: '56px',
                height: '56px',
                borderRadius: '16px',
                background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '20px',
                fontSize: '24px',
                color: 'white',
                boxShadow: '0 8px 24px rgba(255, 122, 26, 0.3)'
              }}>
                {usp.icon}
              </div>
              
              <h3 style={{
                fontSize: '18px',
                fontWeight: 700,
                color: '#1F2937',
                marginBottom: '12px'
              }}>
                {usp.title}
              </h3>
              
              <p style={{
                fontSize: '14px',
                color: '#6B7280',
                lineHeight: 1.6,
                marginBottom: '24px'
              }}>
                {usp.description}
              </p>
              
              <div style={{
                background: '#FFF7ED',
                borderRadius: '12px',
                padding: '16px',
                textAlign: 'center'
              }}>
                <div style={{
                  fontSize: '28px',
                  fontWeight: 900,
                  color: '#FF7A1A'
                }}>
                  {usp.metric}
                </div>
                <div style={{
                  fontSize: '12px',
                  color: '#C2410C',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px'
                }}>
                  {usp.metricLabel}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Competitor Comparison */}
      <div style={{
        background: 'white',
        borderRadius: '32px',
        padding: '48px',
        border: '2px solid #F3F4F6',
        marginBottom: '60px'
      }}>
        <div style={{ textAlign: 'center', marginBottom: '40px' }}>
          <h2 style={{
            fontSize: '36px',
            fontWeight: 800,
            color: '#1F2937',
            marginBottom: '12px',
            letterSpacing: '-1px'
          }}>
            Competitive <span style={{ color: '#FF7A1A' }}>Analysis</span>
          </h2>
          <p style={{ fontSize: '18px', color: '#6B7280' }}>
            Feature-by-feature comparison with leading platforms
          </p>
        </div>

        {/* Competitor Summary Cards */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(5, 1fr)',
          gap: '16px',
          marginBottom: '40px'
        }}>
          {competitors.map((comp, idx) => {
            const key = comp.name === '44.01 MinRV' ? 'us' : 
                        comp.name === 'Mangrove' ? 'mangrove' :
                        comp.name === 'Pachama' ? 'pachama' : 
                        comp.name === 'Sylvera' ? 'sylvera' : 'isometric';
            const counts = countFeatures(key);
            
            return (
              <div key={idx} style={{
                background: comp.isUs 
                  ? 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)'
                  : '#F9FAFB',
                borderRadius: '20px',
                padding: '24px',
                textAlign: 'center',
                border: comp.isUs ? 'none' : '2px solid #E5E7EB',
                position: 'relative',
                overflow: 'hidden'
              }}>
                {comp.isUs && (
                  <div style={{
                    position: 'absolute',
                    top: '12px',
                    right: '12px',
                    background: 'rgba(255, 255, 255, 0.2)',
                    borderRadius: '100px',
                    padding: '4px 12px',
                    fontSize: '10px',
                    fontWeight: 700,
                    color: 'white',
                    textTransform: 'uppercase',
                    letterSpacing: '1px'
                  }}>
                    ★ Our Platform
                  </div>
                )}
                
                <div style={{
                  fontSize: '36px',
                  marginBottom: '12px'
                }}>
                  {comp.logo}
                </div>
                
                <div style={{
                  fontSize: '16px',
                  fontWeight: 700,
                  color: comp.isUs ? 'white' : '#1F2937',
                  marginBottom: '4px'
                }}>
                  {comp.name}
                </div>
                
                <div style={{
                  fontSize: '10px',
                  color: comp.isUs ? 'rgba(255,255,255,0.8)' : '#6B7280',
                  marginBottom: '8px'
                }}>
                  {comp.tagline}
                </div>

                <div style={{
                  fontSize: '10px',
                  color: comp.isUs ? 'rgba(255,255,255,0.7)' : '#9CA3AF',
                  marginBottom: '16px',
                  padding: '4px 8px',
                  background: comp.isUs ? 'rgba(255,255,255,0.1)' : '#F3F4F6',
                  borderRadius: '100px',
                  display: 'inline-block'
                }}>
                  {comp.funding}
                </div>
                
                <div style={{
                  background: comp.isUs ? 'rgba(255,255,255,0.2)' : 'white',
                  borderRadius: '12px',
                  padding: '12px',
                  border: comp.isUs ? 'none' : '1px solid #E5E7EB'
                }}>
                  <div style={{
                    fontSize: '24px',
                    fontWeight: 900,
                    color: comp.isUs ? 'white' : comp.color
                  }}>
                    {counts.full}/{counts.total}
                  </div>
                  <div style={{
                    fontSize: '10px',
                    color: comp.isUs ? 'rgba(255,255,255,0.8)' : '#6B7280',
                    fontWeight: 600,
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px'
                  }}>
                    Full Features
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Category Tabs */}
        <div style={{
          display: 'flex',
          gap: '12px',
          marginBottom: '32px',
          overflowX: 'auto',
          paddingBottom: '8px'
        }}>
          {featureCategories.map((cat, idx) => (
            <button
              key={idx}
              onClick={() => setActiveCategory(idx)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '12px 24px',
                borderRadius: '100px',
                border: 'none',
                background: activeCategory === idx 
                  ? 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)'
                  : '#F3F4F6',
                color: activeCategory === idx ? 'white' : '#6B7280',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.3s ease',
                whiteSpace: 'nowrap'
              }}
            >
              {cat.icon}
              {cat.category}
            </button>
          ))}
        </div>

        {/* Feature Table */}
        <div style={{
          borderRadius: '16px',
          overflow: 'hidden',
          border: '2px solid #F3F4F6'
        }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F9FAFB' }}>
                <th style={{
                  padding: '16px 24px',
                  textAlign: 'left',
                  fontSize: '12px',
                  fontWeight: 700,
                  color: '#6B7280',
                  letterSpacing: '1px',
                  textTransform: 'uppercase',
                  width: '35%'
                }}>
                  Feature
                </th>
                {competitors.map((comp, idx) => (
                  <th key={idx} style={{
                    padding: '16px',
                    textAlign: 'center',
                    fontSize: '12px',
                    fontWeight: 700,
                    color: comp.isUs ? '#FF7A1A' : '#6B7280',
                    letterSpacing: '0.5px',
                    background: comp.isUs ? '#FFF7ED' : 'transparent'
                  }}>
                    {comp.name.split(' ')[0]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {featureCategories[activeCategory].features.map((feature, idx) => (
                <tr key={idx} style={{
                  borderTop: '1px solid #F3F4F6',
                  transition: 'background 0.2s ease'
                }}>
                  <td style={{
                    padding: '16px 24px',
                    fontSize: '14px',
                    color: '#374151',
                    fontWeight: 500
                  }}>
                    {feature.name}
                  </td>
                  <td style={{ 
                    padding: '16px', 
                    textAlign: 'center',
                    background: 'rgba(255, 122, 26, 0.05)'
                  }}>
                    {getStatusIcon(feature.us, true)}
                  </td>
                  <td style={{ padding: '16px', textAlign: 'center' }}>
                    {getStatusIcon(feature.mangrove)}
                  </td>
                  <td style={{ padding: '16px', textAlign: 'center' }}>
                    {getStatusIcon(feature.pachama)}
                  </td>
                  <td style={{ padding: '16px', textAlign: 'center' }}>
                    {getStatusIcon(feature.sylvera)}
                  </td>
                  <td style={{ padding: '16px', textAlign: 'center' }}>
                    {getStatusIcon(feature.isometric)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Legend */}
        <div style={{
          display: 'flex',
          gap: '32px',
          justifyContent: 'center',
          marginTop: '24px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {getStatusIcon('full')}
            <span style={{ fontSize: '13px', color: '#6B7280' }}>Full Support</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {getStatusIcon('partial')}
            <span style={{ fontSize: '13px', color: '#6B7280' }}>Partial Support</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {getStatusIcon('none')}
            <span style={{ fontSize: '13px', color: '#6B7280' }}>Not Available</span>
          </div>
        </div>
      </div>

      {/* Why Not Others - Competitive Moat */}
      <div style={{
        background: 'linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)',
        borderRadius: '32px',
        padding: '48px',
        marginBottom: '60px',
        border: '2px solid #F59E0B'
      }}>
        <h2 style={{
          fontSize: '32px',
          fontWeight: 800,
          color: '#92400E',
          marginBottom: '32px',
          textAlign: 'center'
        }}>
          🎯 Why Not The Others?
        </h2>
        
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: '24px'
        }}>
          <div style={{
            background: 'white',
            borderRadius: '20px',
            padding: '28px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.05)'
          }}>
            <h3 style={{ color: '#059669', fontSize: '18px', fontWeight: 700, marginBottom: '16px' }}>
              🌿 Mangrove Systems (Seed Stage)
            </h3>
            <p style={{ color: '#6B7280', fontSize: '14px', lineHeight: 1.7, marginBottom: '16px' }}>
              <strong>Focus:</strong> General digital MRV for carbon projects<br/>
              <strong>Gap:</strong> Generic MRV platform without mineralization-specific workflows. No AI-powered 
              parameter prediction, limited Puro GSC 2024 compliance, no intelligent automation.
            </p>
            <div style={{ color: '#DC2626', fontSize: '13px', fontWeight: 600 }}>
              ❌ Generic MRV, no mineralization specialization
            </div>
          </div>

          <div style={{
            background: 'white',
            borderRadius: '20px',
            padding: '28px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.05)'
          }}>
            <h3 style={{ color: '#22C55E', fontSize: '18px', fontWeight: 700, marginBottom: '16px' }}>
              🌲 Pachama ($79M raised)
            </h3>
            <p style={{ color: '#6B7280', fontSize: '14px', lineHeight: 1.7, marginBottom: '16px' }}>
              <strong>Focus:</strong> Nature-based solutions (forests only)<br/>
              <strong>Gap:</strong> No support for engineered CDR, mineralization, or industrial carbon capture. 
              Their AI focuses on satellite imagery for forest monitoring - completely different use case.
            </p>
            <div style={{ color: '#DC2626', fontSize: '13px', fontWeight: 600 }}>
              ❌ Cannot serve mineralization projects
            </div>
          </div>

          <div style={{
            background: 'white',
            borderRadius: '20px',
            padding: '28px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.05)'
          }}>
            <h3 style={{ color: '#10B981', fontSize: '18px', fontWeight: 700, marginBottom: '16px' }}>
              🍃 Sylvera ($65M raised)
            </h3>
            <p style={{ color: '#6B7280', fontSize: '14px', lineHeight: 1.7, marginBottom: '16px' }}>
              <strong>Focus:</strong> Carbon credit ratings & analytics<br/>
              <strong>Gap:</strong> They rate credits AFTER issuance - not an MRV platform. No project-level 
              data management, LCA calculation, or DMRV capabilities.
            </p>
            <div style={{ color: '#DC2626', fontSize: '13px', fontWeight: 600 }}>
              ❌ Ratings platform, not MRV software
            </div>
          </div>

          <div style={{
            background: 'white',
            borderRadius: '20px',
            padding: '28px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.05)'
          }}>
            <h3 style={{ color: '#8B5CF6', fontSize: '18px', fontWeight: 700, marginBottom: '16px' }}>
              ⚗️ Isometric ($26M raised)
            </h3>
            <p style={{ color: '#6B7280', fontSize: '14px', lineHeight: 1.7, marginBottom: '16px' }}>
              <strong>Focus:</strong> CDR registry (issuing credits)<br/>
              <strong>Gap:</strong> They're a registry, not an MRV platform. Projects need software like 44.01 MinRV 
              to prepare data BEFORE submitting to Isometric for credit issuance.
            </p>
            <div style={{ color: '#10B981', fontSize: '13px', fontWeight: 600 }}>
              ✅ Complementary - we help projects submit TO Isometric
            </div>
          </div>
        </div>
      </div>

      {/* Core Technology Section */}
      <div style={{
        background: 'linear-gradient(135deg, #FFF7ED 0%, #FFEDD5 100%)',
        borderRadius: '32px',
        padding: '60px',
        marginBottom: '60px',
        border: '2px solid rgba(255, 122, 26, 0.2)'
      }}>
        <div style={{ textAlign: 'center', marginBottom: '48px' }}>
          <h2 style={{
            fontSize: '36px',
            fontWeight: 800,
            color: '#1F2937',
            marginBottom: '12px',
            letterSpacing: '-1px'
          }}>
            Core <span style={{ color: '#FF7A1A' }}>Technology Stack</span>
          </h2>
          <p style={{ fontSize: '18px', color: '#6B7280' }}>
            Enterprise-grade architecture built for scale and reliability
          </p>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '24px'
        }}>
          {[
            {
              icon: <BulbOutlined />,
              title: 'AI Intelligence Engine',
              items: ['GPT-4 powered parameter prediction', 'Monte Carlo uncertainty analysis', 'Anomaly detection algorithms', 'Smart validation suggestions']
            },
            {
              icon: <CloudServerOutlined />,
              title: 'Cloud Infrastructure',
              items: ['Multi-tenant PostgreSQL database', 'Node.js/Express API backend', 'Next.js React frontend', 'PM2 process management']
            },
            {
              icon: <LockOutlined />,
              title: 'Security & Compliance',
              items: ['Role-based access control', 'Audit trail logging', 'Data encryption at rest', 'SOC 2 ready architecture']
            },
            {
              icon: <ApiOutlined />,
              title: 'Integration Layer',
              items: ['RESTful API architecture', 'IoT sensor connectors', 'CSV/JSON bulk import', 'Webhook notifications']
            },
            {
              icon: <DatabaseOutlined />,
              title: 'Data Processing',
              items: ['Real-time DMRV pipeline', 'Formula calculation engine', 'YAML-driven methodology', 'Automated aggregation']
            },
            {
              icon: <AuditOutlined />,
              title: 'Reporting Engine',
              items: ['Dynamic PDF generation', 'Interactive diagnostics', 'Carbon credit valuation', 'Compliance checklists']
            },
          ].map((tech, idx) => (
            <div key={idx} style={{
              background: 'white',
              borderRadius: '20px',
              padding: '28px',
              border: '1px solid rgba(255, 122, 26, 0.1)',
              boxShadow: '0 4px 20px rgba(255, 122, 26, 0.06)'
            }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '16px',
                fontSize: '20px',
                color: 'white'
              }}>
                {tech.icon}
              </div>
              
              <h3 style={{
                fontSize: '16px',
                fontWeight: 700,
                color: '#1F2937',
                marginBottom: '16px'
              }}>
                {tech.title}
              </h3>
              
              <ul style={{
                listStyle: 'none',
                padding: 0,
                margin: 0
              }}>
                {tech.items.map((item, i) => (
                  <li key={i} style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    fontSize: '13px',
                    color: '#6B7280',
                    marginBottom: '10px'
                  }}>
                    <ArrowRightOutlined style={{ color: '#FF7A1A', fontSize: 10 }} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Call to Action */}
      <div style={{
        background: 'linear-gradient(135deg, #FF7A1A 0%, #FF9500 100%)',
        borderRadius: '32px',
        padding: '60px',
        textAlign: 'center',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{
          position: 'absolute',
          top: -100,
          right: -100,
          width: 400,
          height: 400,
          background: 'radial-gradient(circle, rgba(255, 255, 255, 0.15) 0%, transparent 70%)',
          pointerEvents: 'none'
        }} />
        
        <TrophyOutlined style={{ fontSize: 64, color: 'rgba(255, 255, 255, 0.9)', marginBottom: 24 }} />
        
        <h2 style={{
          fontSize: '40px',
          fontWeight: 800,
          color: 'white',
          marginBottom: '16px',
          letterSpacing: '-1px'
        }}>
          Ready to Lead the Carbon MRV Revolution
        </h2>
        
        <p style={{
          fontSize: '20px',
          color: 'rgba(255, 255, 255, 0.9)',
          maxWidth: '700px',
          margin: '0 auto 32px',
          lineHeight: 1.6
        }}>
          44.01 MinRV is positioned to become the industry standard for CDR verification. 
          Join us in building a more transparent, efficient, and trustworthy carbon removal ecosystem.
        </p>
        
        <div style={{
          display: 'flex',
          gap: '16px',
          justifyContent: 'center'
        }}>
          <button
            type="button"
            onClick={() => router.push('/landingpage?demo=1')}
            style={{
              padding: '16px 40px',
              borderRadius: '100px',
              border: 'none',
              background: 'white',
              color: '#FF7A1A',
              fontSize: '16px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.15)'
            }}
          >
            <RocketOutlined />
            Request Demo
          </button>
        </div>
      </div>

      {/* Footer */}
      <div style={{
        textAlign: 'center',
        marginTop: '48px',
        padding: '24px',
        color: '#9CA3AF',
        fontSize: '14px'
      }}>
        <p>Confidential • 44.01 MinRV • Board Meeting {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</p>
        <p style={{ fontSize: '12px', marginTop: '8px' }}>
          Market data sources: McKinsey/TSVCM (2021), Grand View Research (2024), Boston Consulting Group (2023), Markets and Markets (2024)
        </p>
      </div>
    </div>
  );
};

export default StakeholderReviewPage;
