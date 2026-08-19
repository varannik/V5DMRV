// src/app/utils/chatContext.ts

import { ChatContext } from '@/types/chat.types';

/**
 * Gather contextual information from the application state
 * This helps the AI understand what the user is currently viewing/working on
 */
export const getChatContext = (): ChatContext => {
  const context: ChatContext = {};

  // Detect current page
  if (typeof window !== 'undefined') {
    const pathname = window.location.pathname;
    
    if (pathname.includes('/process')) {
      context.page = 'Process Management';
    } else if (pathname.includes('/project')) {
      context.page = 'Project Management';
    } else if (pathname.includes('/registry')) {
      context.page = 'Registry Selection';
    } else if (pathname.includes('/data-mapping')) {
      context.page = 'Data Mapping';
    } else if (pathname.includes('/data-validation')) {
      context.page = 'Data Validation / DQA';
    } else if (pathname.includes('/monitoring')) {
      context.page = 'Data Monitoring';
    } else if (pathname.includes('/report')) {
      context.page = 'Report Generation';
    }

    // Get project information from localStorage
    try {
      const projectName = localStorage.getItem('projectname');
      const projectId = localStorage.getItem('projectId');
      const projectType = localStorage.getItem('projectType');
      
      if (projectName && projectId) {
        context.project = {
          name: projectName,
          id: projectId,
          type: projectType || 'Unknown'
        };
      }
    } catch (error) {
      console.warn('Could not read project context:', error);
    }

    // Check for stored DQA anomalies (you can store this when DQA runs)
    try {
      const storedAnomalies = sessionStorage.getItem('currentAnomalies');
      if (storedAnomalies) {
        context.anomalies = JSON.parse(storedAnomalies);
      }
    } catch (error) {
      console.warn('Could not read anomaly context:', error);
    }

    // Check for stored errors
    try {
      const storedError = sessionStorage.getItem('lastError');
      if (storedError) {
        context.error = storedError;
      }
    } catch (error) {
      console.warn('Could not read error context:', error);
    }
  }

  return context;
};

/**
 * Store anomalies in session storage so AI can reference them
 */
export const storeAnomaliesContext = (anomalies: any[]): void => {
  if (typeof window !== 'undefined') {
    try {
      const simplified = anomalies.slice(0, 5).map(a => ({
        parameter: a.parameter,
        currentValue: a.currentValue,
        unit: a.unit,
        threshold: {
          min: a.threshold.min,
          max: a.threshold.max
        },
        severity: a.detection.severity
      }));
      sessionStorage.setItem('currentAnomalies', JSON.stringify(simplified));
    } catch (error) {
      console.warn('Could not store anomalies context:', error);
    }
  }
};

/**
 * Store error context so AI can help troubleshoot
 */
export const storeErrorContext = (error: string): void => {
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem('lastError', error);
      // Auto-clear after 5 minutes
      setTimeout(() => {
        sessionStorage.removeItem('lastError');
      }, 5 * 60 * 1000);
    } catch (error) {
      console.warn('Could not store error context:', error);
    }
  }
};

/**
 * Clear all context (useful when navigating away or logging out)
 */
export const clearChatContext = (): void => {
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('currentAnomalies');
      sessionStorage.removeItem('lastError');
    } catch (error) {
      console.warn('Could not clear context:', error);
    }
  }
};