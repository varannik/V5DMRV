/**
 * Auto-Save Hook
 * Automatically saves data to localStorage as user works
 */

import { useEffect, useRef } from 'react';

interface AutoSaveOptions {
  enabled: boolean;
  debounceMs?: number;
  storageKey: string;
}

export const useAutoSave = (
  data: any,
  options: AutoSaveOptions
) => {
  const { enabled, debounceMs = 1000, storageKey } = options;
  const timeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);
  const lastSavedRef = useRef<string>('');

  useEffect(() => {
    if (!enabled || !data) return;

    const currentDataString = JSON.stringify(data);
    
    // Skip if data hasn't changed
    if (currentDataString === lastSavedRef.current) return;

    // Clear existing timeout
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Set new timeout for debounced save
    timeoutRef.current = setTimeout(() => {
      console.log(`💾 Auto-save: Saving to ${storageKey}...`);
      localStorage.setItem(storageKey, currentDataString);
      lastSavedRef.current = currentDataString;
      
      // Dispatch event for other components
      window.dispatchEvent(new CustomEvent('dataAutoSaved', { 
        detail: { storageKey, timestamp: new Date().toISOString() } 
      }));
      
      console.log('✅ Auto-save: Complete');
    }, debounceMs);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [data, enabled, debounceMs, storageKey]);
};

