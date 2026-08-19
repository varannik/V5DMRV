/**
 * LiveBadge - Phase 7
 *
 * Shared component that opens an SSE connection to the MinRV lifecycle
 * stream for a project and surfaces connection status as an Ant Design
 * badge ("Live" / "Reconnecting…" / "Offline"). Consumers provide an
 * onEvent callback to act on pushed lifecycle updates.
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import { Badge, Space, Tooltip } from "antd";
import { openLifecycleStream } from "../services/api/parityAPI";

interface Props {
  projectId?: string;
  onEvent?: (event: { type: string; data: any }) => void;
  showLabel?: boolean;
}

const LiveBadge: React.FC<Props> = ({ projectId, onEvent, showLabel = true }) => {
  const [status, setStatus] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!projectId) { setStatus('offline'); return; }
    try {
      const es = openLifecycleStream(projectId);
      esRef.current = es;
      es.onopen = () => setStatus('live');
      es.onerror = () => setStatus('offline');
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          onEvent?.(parsed);
        } catch { /* ignore */ }
      };
      return () => { es.close(); esRef.current = null; };
    } catch {
      setStatus('offline');
    }
  }, [projectId, onEvent]);

  const color = status === 'live' ? '#52c41a' : status === 'connecting' ? '#faad14' : '#8c8c8c';
  const text = status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Offline';
  const tip = status === 'live'
    ? 'Real-time updates from MinRV backend (and Certify webhooks) are streaming to this screen.'
    : status === 'connecting'
      ? 'Opening live update stream…'
      : 'Live updates unavailable — using polled data only.';

  return (
    <Tooltip title={tip}>
      <Space size={6}>
        <Badge color={color} />
        {showLabel && <span style={{ fontSize: 12, color: '#64748b' }}>{text}</span>}
      </Space>
    </Tooltip>
  );
};

export default LiveBadge;
