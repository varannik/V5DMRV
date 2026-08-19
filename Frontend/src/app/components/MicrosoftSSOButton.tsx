"use client";

import React, { useState, useEffect } from 'react';
import { Button } from 'antd';
import { UserOutlined, LoadingOutlined } from '@ant-design/icons';
import { API_BASE_URL } from '../services/schema';

interface MicrosoftSSOButtonProps {
  onError?: (error: string) => void;
  className?: string;
  size?: 'small' | 'middle' | 'large';
  block?: boolean;
}

const MicrosoftSSOButton: React.FC<MicrosoftSSOButtonProps> = ({ 
  onError, 
  className = '',
  size = 'large',
  block = false 
}) => {
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleMicrosoftLogin = async () => {
    if (!mounted) return;
    
    try {
      setLoading(true);
      
      const response = await fetch(`${API_BASE_URL}sso/microsoft/login`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to initiate Microsoft SSO');
      }

      const { authUrl } = await response.json();
      window.location.href = authUrl;
    } catch (error: any) {
      console.error('Microsoft SSO error:', error);
      onError?.(error.message || 'Failed to initiate Microsoft login');
    } finally {
      setLoading(false);
    }
  };

  if (!mounted) {
    return (
      <div className={`microsoft-sso-container ${className}`}>
        <Button
          type="default"
          size={size}
          block={block}
          disabled
          className="microsoft-sso-button"
          style={{
            height: size === 'large' ? '48px' : size === 'middle' ? '40px' : '32px',
            fontSize: size === 'large' ? '16px' : size === 'middle' ? '14px' : '12px',
            fontWeight: '500',
            border: '2px solid #0078d4',
            color: '#0078d4',
            background: '#ffffff',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
          }}
        >
          Continue with Microsoft
        </Button>
      </div>
    );
  }

  return (
    <div className={`microsoft-sso-container ${className}`}>
      <Button
        type="default"
        size={size}
        block={block}
        icon={loading ? <LoadingOutlined /> : <UserOutlined />}
        onClick={handleMicrosoftLogin}
        loading={loading}
        className="microsoft-sso-button"
        style={{
          height: size === 'large' ? '48px' : size === 'middle' ? '40px' : '32px',
          fontSize: size === 'large' ? '16px' : size === 'middle' ? '14px' : '12px',
          fontWeight: '500',
          border: '2px solid #0078d4',
          color: '#0078d4',
          background: '#ffffff',
          borderRadius: '8px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          transition: 'all 0.3s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = '#0078d4';
          e.currentTarget.style.color = '#ffffff';
          e.currentTarget.style.borderColor = '#0078d4';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = '#ffffff';
          e.currentTarget.style.color = '#0078d4';
          e.currentTarget.style.borderColor = '#0078d4';
        }}
      >
        {loading ? 'Connecting...' : 'Continue with Microsoft'}
      </Button>
    </div>
  );
};

export default MicrosoftSSOButton;