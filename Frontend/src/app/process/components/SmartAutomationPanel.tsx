/**
 * Smart Automation Panel
 * UI component that displays and controls all automation features
 */

'use client';

import React, { useState } from 'react';
import { Card, Switch, Button, Badge, Tooltip, Tag, List, Modal, Spin, message, Input } from 'antd';
import {
  ThunderboltOutlined,
  RobotOutlined,
  SaveOutlined,
  CheckCircleOutlined,
  SyncOutlined,
  BulbOutlined,
  WarningOutlined,
  InfoCircleOutlined,
  RocketOutlined,
  ExclamationCircleOutlined,
  EditOutlined,
  CloseOutlined
} from '@ant-design/icons';
import stylesModule from './ComplianceStep.module.css';
import type { SmartSuggestion } from '@/app/services/smartSuggestions';

interface SmartAutomationPanelProps {
  // Auto-calculation
  autoCalculationEnabled: boolean;
  onToggleAutoCalculation: (enabled: boolean) => void;
  isAutoCalculating?: boolean;
  
  // Auto-save
  autoSaveEnabled: boolean;
  onToggleAutoSave: (enabled: boolean) => void;
  lastSavedAt?: Date;
  
  // Live validation
  liveValidationEnabled: boolean;
  onToggleLiveValidation: (enabled: boolean) => void;
  validationErrors?: number;
  validationWarnings?: number;
  
  // AI Suggestions
  onRequestSuggestions: () => Promise<SmartSuggestion[]>;
  onApplySuggestion: (suggestion: SmartSuggestion) => void;
}

const SmartAutomationPanel: React.FC<SmartAutomationPanelProps> = ({
  autoCalculationEnabled,
  onToggleAutoCalculation,
  isAutoCalculating,
  autoSaveEnabled,
  onToggleAutoSave,
  lastSavedAt,
  liveValidationEnabled,
  onToggleLiveValidation,
  validationErrors = 0,
  validationWarnings = 0,
  onRequestSuggestions,
  onApplySuggestion
}) => {
  const [showSuggestionsModal, setShowSuggestionsModal] = useState(false);
  const [suggestions, setSuggestions] = useState<SmartSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [useCustomValue, setUseCustomValue] = useState<Record<number, boolean>>({});
  const [messageApi, contextHolder] = message.useMessage();

  const handleRequestSuggestions = async () => {
    setLoadingSuggestions(true);
    setShowSuggestionsModal(true);
    
    try {
      const aiSuggestions = await onRequestSuggestions();
      setSuggestions(aiSuggestions);
      
      if (aiSuggestions.length === 0) {
        messageApi.info('No suggestions needed - all parameters look good!');
      }
    } catch (error) {
      messageApi.error('Failed to generate suggestions');
      console.error(error);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleApplySuggestion = (suggestion: SmartSuggestion, index: number) => {
    const valueToApply = useCustomValue[index] && customValues[suggestion.parameter]
      ? customValues[suggestion.parameter]
      : suggestion.suggestedValue;
    
    const modifiedSuggestion = {
      ...suggestion,
      suggestedValue: valueToApply
    };
    
    onApplySuggestion(modifiedSuggestion);
    messageApi.success({
      content: `✅ Applied: ${suggestion.parameter} = ${valueToApply}`,
      duration: 4,
      style: {
        marginTop: '20vh',
      }
    });
    
    // Remove applied suggestion from list and reset states
    setSuggestions(prev => prev.filter(s => s.parameter !== suggestion.parameter));
    setCustomValues(prev => {
      const newValues = { ...prev };
      delete newValues[suggestion.parameter];
      return newValues;
    });
    setUseCustomValue(prev => {
      const newStates = { ...prev };
      delete newStates[index];
      return newStates;
    });
    
    // If no more suggestions, show success state briefly then close
    if (suggestions.length === 1) {
      setTimeout(() => {
        setShowSuggestionsModal(false);
      }, 1500);
    }
  };

  const getConfidenceColor = (confidence: string) => {
    if (confidence === 'high') return '#52c41a';
    if (confidence === 'medium') return '#faad14';
    return '#8c8c8c';
  };

  return (
    <>
      {contextHolder}
      <Card
        style={{
          marginBottom: 24,
          borderRadius: 12,
          border: '1px solid #e6f7ff',
          boxShadow: '0 2px 8px rgba(24, 144, 255, 0.08)',
          background: 'linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 20 }}>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #1890ff 0%, #40a9ff 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 4px 12px rgba(24, 144, 255, 0.3)'
            }}>
              <RocketOutlined style={{ fontSize: 20, color: '#fff' }} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#1a1a1a' }}>
                🤖 Smart Automation
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: '#8c8c8c' }}>
                AI-powered features to make your work easier
              </p>
            </div>
          </div>

          {/* AI Suggestions Button */}
          <Button
            type="primary"
            icon={<BulbOutlined />}
            onClick={handleRequestSuggestions}
            style={{
              borderRadius: 8,
              background: 'linear-gradient(135deg, #ff7a1a 0%, #ff914d 100%)',
              border: 'none',
              fontWeight: 600,
              boxShadow: '0 4px 12px rgba(255, 122, 26, 0.3)'
            }}
          >
            Get AI Suggestions
          </Button>
        </div>

        {/* Automation Features Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 16,
          marginTop: 20
        }}>
          {/* Auto-Calculation */}
          <div style={{
            padding: '14px 16px',
            background: '#ffffff',
            borderRadius: 10,
            border: '1px solid #f0f0f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: autoCalculationEnabled ? '#e6fffb' : '#fafafa',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <ThunderboltOutlined style={{ 
                  fontSize: 16, 
                  color: autoCalculationEnabled ? '#13c2c2' : '#8c8c8c' 
                }} />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a' }}>
                  Auto-Calculation
                  {isAutoCalculating && <SyncOutlined spin style={{ marginLeft: 8, color: '#1890ff' }} />}
                </div>
                <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                  Recalculates on data change
                </div>
              </div>
            </div>
            <Switch 
              checked={autoCalculationEnabled}
              onChange={onToggleAutoCalculation}
            />
          </div>

          {/* Auto-Save */}
          <div style={{
            padding: '14px 16px',
            background: '#ffffff',
            borderRadius: 10,
            border: '1px solid #f0f0f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: autoSaveEnabled ? '#f0f5ff' : '#fafafa',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <SaveOutlined style={{ 
                  fontSize: 16, 
                  color: autoSaveEnabled ? '#1890ff' : '#8c8c8c' 
                }} />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a' }}>
                  Auto-Save
                </div>
                <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                  {lastSavedAt 
                    ? `Saved ${new Date(lastSavedAt).toLocaleTimeString()}`
                    : 'Saves continuously'
                  }
                </div>
              </div>
            </div>
            <Switch 
              checked={autoSaveEnabled}
              onChange={onToggleAutoSave}
            />
          </div>

          {/* Live Validation */}
          <div style={{
            padding: '14px 16px',
            background: '#ffffff',
            borderRadius: 10,
            border: '1px solid #f0f0f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: liveValidationEnabled ? '#fff7e6' : '#fafafa',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <CheckCircleOutlined style={{ 
                  fontSize: 16, 
                  color: liveValidationEnabled ? '#faad14' : '#8c8c8c' 
                }} />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#1a1a1a', display: 'flex', alignItems: 'center', gap: 6 }}>
                  Live Validation
                  {validationErrors > 0 && (
                    <Badge count={validationErrors} style={{ backgroundColor: '#ff4d4f' }} />
                  )}
                  {validationWarnings > 0 && (
                    <Badge count={validationWarnings} style={{ backgroundColor: '#faad14' }} />
                  )}
                </div>
                <div style={{ fontSize: 11, color: '#8c8c8c' }}>
                  Validates as you type
                </div>
              </div>
            </div>
            <Switch 
              checked={liveValidationEnabled}
              onChange={onToggleLiveValidation}
            />
          </div>
        </div>

        {/* Status Banner */}
        {(autoCalculationEnabled || autoSaveEnabled || liveValidationEnabled) && (
          <div style={{
            marginTop: 16,
            padding: '10px 14px',
            background: '#e6f7ff',
            borderRadius: 8,
            border: '1px solid #91d5ff',
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}>
            <InfoCircleOutlined style={{ color: '#1890ff', fontSize: 14 }} />
            <span style={{ fontSize: 12, color: '#0050b3' }}>
              <strong>Smart Mode Active:</strong> Your work is being automated and saved automatically
            </span>
          </div>
        )}
      </Card>

      {/* AI Suggestions Modal - Professional Style */}
      <Modal
        title={null}
        open={showSuggestionsModal}
        onCancel={() => setShowSuggestionsModal(false)}
        footer={null}
        width={1000}
        centered
        className={stylesModule.customModal}
        styles={{ body: { padding: 0 } }}
      >
        <div className={`${stylesModule.modalHeader} ${stylesModule.modalHeaderOrange}`}>
          <div className={stylesModule.modalHeaderContent}>
            <h2 className={stylesModule.modalHeaderTitle}>AI Smart Suggestions</h2>
            <p className={stylesModule.modalHeaderSubtitle}>Advanced methodology analysis & parameter optimization</p>
          </div>
        </div>

        <div className={stylesModule.modalBody}>
          {loadingSuggestions ? (
            <div style={{ textAlign: 'center', padding: '80px 20px' }}>
              <Spin size="large" />
              <div style={{ marginTop: 24, color: '#1e293b', fontWeight: 800, fontSize: 20 }}>
                Analyzing Project Data...
              </div>
              <div style={{ color: '#64748b', fontSize: 15, marginTop: 8, maxWidth: '400px', margin: '8px auto' }}>
                Our AI is cross-referencing your inputs with registry-specific methodology rules.
              </div>
            </div>
          ) : suggestions.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '80px 20px' }}>
              <div style={{
                width: 100,
                height: 100,
                borderRadius: '50%',
                background: 'rgba(16, 185, 129, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 24px'
              }}>
                <CheckCircleOutlined style={{ fontSize: 56, color: '#10b981' }} />
              </div>
              <div style={{ fontSize: 24, fontWeight: 900, color: '#1e293b', marginBottom: 12 }}>
                Your Project is Optimized!
              </div>
              <div style={{ fontSize: 16, color: '#64748b', maxWidth: '450px', margin: '0 auto' }}>
                No anomalies or optimization suggestions found. All parameters align with methodology requirements.
              </div>
            </div>
          ) : (
            <>
              {/* Stats Banner */}
              <div style={{
                padding: '24px 32px',
                background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)',
                borderRadius: 20,
                border: '1px solid #e2e8f0',
                marginBottom: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <Badge count={suggestions.length} style={{ backgroundColor: '#ff7a1a', height: 28, minWidth: 28, fontSize: 14, fontWeight: 800, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }} />
                  <div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: '#1e293b' }}>
                      Optimization Opportunities
                    </div>
                    <div style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>
                      Review and apply AI-suggested corrections
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 12 }}>
                  <Tag style={{ borderRadius: 8, padding: '6px 12px', fontWeight: 700, background: '#fff', border: '1px solid #e2e8f0', color: '#1e293b' }}>
                    ⚡ AUTO-SYNC ACTIVE
                  </Tag>
                </div>
              </div>

              {/* Suggestions List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxHeight: '500px', overflowY: 'auto', paddingRight: 8 }}>
                {suggestions.map((suggestion, index) => {
                  const isValidationFix = suggestion.source === 'validation_fix';
                  
                  return (
                    <div
                      key={index}
                      style={{
                        padding: '32px',
                        borderRadius: 24,
                        background: '#fff',
                        border: isValidationFix 
                          ? '2px solid rgba(255, 122, 26, 0.2)'
                          : '2px solid rgba(59, 130, 246, 0.1)',
                        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.04)',
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        position: 'relative',
                        overflow: 'hidden'
                      }}
                    >
                      <div style={{ display: 'flex', gap: 32 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                            <span style={{ 
                              fontSize: 22, 
                              fontWeight: 900, 
                              color: '#0f172a',
                              letterSpacing: '-0.5px',
                              fontFamily: 'Space Grotesk, sans-serif'
                            }}>
                              {suggestion.parameter}
                            </span>
                            {isValidationFix ? (
                              <Tag 
                                color="orange" 
                                style={{ 
                                  borderRadius: 8, 
                                  fontWeight: 800, 
                                  fontSize: 11,
                                  padding: '4px 12px',
                                  border: 'none',
                                  textTransform: 'uppercase'
                                }}
                              >
                                Critical Fix
                              </Tag>
                            ) : (
                              <Tag 
                                color="blue" 
                                style={{ 
                                  borderRadius: 8, 
                                  fontWeight: 800, 
                                  fontSize: 11,
                                  padding: '4px 12px',
                                  border: 'none',
                                  textTransform: 'uppercase'
                                }}
                              >
                                Suggestion
                              </Tag>
                            )}
                            <Tag
                              color={getConfidenceColor(suggestion.confidence)}
                              style={{ 
                                borderRadius: 8, 
                                fontWeight: 800, 
                                fontSize: 11,
                                padding: '4px 12px',
                                border: 'none',
                                textTransform: 'uppercase'
                              }}
                            >
                              {suggestion.confidence} Confidence
                            </Tag>
                          </div>
                          
                          {/* Validation Error Box */}
                          {isValidationFix && suggestion.validationError && (
                            <div style={{
                              padding: '16px 20px',
                              background: '#fff1f0',
                              borderRadius: 16,
                              marginBottom: 20,
                              border: '1px solid #ffa39e',
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 12
                            }}>
                              <WarningOutlined style={{ color: '#ff4d4f', fontSize: 18, marginTop: 2 }} />
                              <div style={{ fontSize: 14, color: '#8c0000', lineHeight: 1.6, fontWeight: 500 }}>
                                {suggestion.validationError}
                              </div>
                            </div>
                          )}
                          
                          <div style={{ 
                            fontSize: 15, 
                            color: '#475569', 
                            lineHeight: 1.8, 
                            background: '#f8fafc',
                            padding: '20px',
                            borderRadius: '16px',
                            border: '1px solid #f1f5f9'
                          }}>
                            <strong style={{ color: '#1e293b' }}>AI Reasoning:</strong><br />
                            {suggestion.reasoning}
                          </div>
                        </div>

                        <div style={{ 
                          width: '320px',
                          display: 'flex', 
                          flexDirection: 'column', 
                          gap: 16,
                          padding: '24px',
                          background: '#f8fafc',
                          borderRadius: '24px',
                          border: '1px solid #f1f5f9'
                        }}>
                          {/* Compare Values */}
                          {suggestion.currentValue !== undefined && (
                            <div style={{ textAlign: 'center', marginBottom: 8 }}>
                              <div style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 8 }}>Current Value</div>
                              <div style={{ fontSize: 18, fontWeight: 700, color: '#94a3b8', textDecoration: 'line-through' }}>
                                {String(suggestion.currentValue)}
                              </div>
                            </div>
                          )}

                          {/* Suggested Value */}
                          <div style={{
                            padding: '20px',
                            borderRadius: 16,
                            background: '#fff',
                            border: isValidationFix ? '3px solid #ff7a1a' : '3px solid #3b82f6',
                            textAlign: 'center',
                            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.05)'
                          }}>
                            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8, fontWeight: 800, textTransform: 'uppercase' }}>
                              Recommended Fix
                            </div>
                            <div style={{
                              fontSize: 28,
                              fontWeight: 900,
                              color: isValidationFix ? '#c2410c' : '#1d4ed8',
                              fontFamily: 'Space Grotesk, sans-serif'
                            }}>
                              {suggestion.suggestedValue}
                            </div>
                          </div>

                          {/* Custom Input */}
                          <div>
                            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8, fontWeight: 800, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <EditOutlined /> Manual Override
                            </div>
                            <Input
                              placeholder="Enter custom value..."
                              value={customValues[suggestion.parameter] || ''}
                              onChange={(e) => {
                                setCustomValues(prev => ({ ...prev, [suggestion.parameter]: e.target.value }));
                                setUseCustomValue(prev => ({ ...prev, [index]: true }));
                              }}
                              style={{
                                height: 44,
                                borderRadius: 10,
                                border: useCustomValue[index] ? '2px solid #10b981' : '1px solid #e2e8f0',
                                fontSize: 15,
                                fontWeight: 600
                              }}
                            />
                          </div>

                          {/* Action Button */}
                          <Button
                            type="primary"
                            size="large"
                            onClick={() => handleApplySuggestion(suggestion, index)}
                            style={{ 
                              borderRadius: 12,
                              fontWeight: 800,
                              height: 52,
                              fontSize: 15,
                              background: isValidationFix 
                                ? 'linear-gradient(135deg, #ff7a1a 0%, #ff914d 100%)'
                                : 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                              border: 'none',
                              boxShadow: isValidationFix
                                ? '0 8px 24px rgba(255, 122, 26, 0.3)'
                                : '0 8px 24px rgba(59, 130, 246, 0.3)',
                              marginTop: 8
                            }}
                          >
                            {useCustomValue[index] ? 'Apply Override' : 'Apply AI Fix'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        
        <div className={stylesModule.modalFooter}>
          <Button 
            size="large" 
            onClick={() => setShowSuggestionsModal(false)}
          >
            Close
          </Button>
          {!loadingSuggestions && suggestions.length > 0 && (
            <Button 
              type="primary" 
              size="large" 
              onClick={() => setShowSuggestionsModal(false)}
            >
              Got it, Continue
            </Button>
          )}
        </div>
      </Modal>
    </>
  );
};

export default SmartAutomationPanel;

