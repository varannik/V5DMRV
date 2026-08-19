/**
 * ValidationProgress - Phase 1 / Phase 7 / Phase 10
 *
 * Mirrors the Isometric Certify "Overview" screen inside MinRV. Renders
 * Draft / Pre-screen / VVB / Validated progress rings plus the sub-task
 * rollup, fed entirely from MinRV's `project_lifecycle_state` + `lifecycle_task`.
 *
 * Subscribes to the SSE lifecycle stream so updates from webhooks appear
 * live without polling.
 */

"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Card, Row, Col, Progress, Tag, Typography, Space, Badge, Button,
  Tooltip, List, Empty, Skeleton, Alert, message,
} from "antd";
import {
  CheckCircleTwoTone,
  ExclamationCircleTwoTone,
  ClockCircleTwoTone,
  WifiOutlined,
  ReloadOutlined,
  RightOutlined,
  StopTwoTone,
} from "@ant-design/icons";
import {
  getLifecycle, recomputeLifecycle, openLifecycleStream,
  STAGE_LABELS, STAGE_ORDER,
  type LifecycleResponse, type LifecycleStage, type LifecycleTask,
} from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;

interface Props {
  projectId?: string;
  onNavigateToTask?: (task: LifecycleTask) => void;
  compact?: boolean;
}

const ring = (complete: number, total: number) => {
  if (!total) return 0;
  return Math.round((Math.min(complete, total) / total) * 100);
};

const stageColor = (stage: LifecycleStage, active: LifecycleStage) => {
  const idx = STAGE_ORDER.indexOf(stage);
  const activeIdx = STAGE_ORDER.indexOf(active);
  if (idx < activeIdx) return '#52c41a'; // done
  if (idx === activeIdx) return '#ff9a44'; // current
  return '#d9d9d9'; // future
};

const taskIcon = (status: LifecycleTask['status']) => {
  switch (status) {
    case 'complete':
    case 'approved':
      return <CheckCircleTwoTone twoToneColor="#52c41a" />;
    case 'blocked':
    case 'rejected':
      return <StopTwoTone twoToneColor="#ff4d4f" />;
    case 'in_progress':
      return <ClockCircleTwoTone twoToneColor="#ff9a44" />;
    default:
      return <ExclamationCircleTwoTone twoToneColor="#d9d9d9" />;
  }
};

const ValidationProgress: React.FC<Props> = ({ projectId, onNavigateToTask, compact = false }) => {
  const effectiveProjectId = useMemo(() =>
    projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : '')
  , [projectId]);

  const [data, setData] = useState<LifecycleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);

  const load = useCallback(async () => {
    if (!effectiveProjectId) {
      setError('Select a project to see its validation progress.');
      setLoading(false);
      return;
    }
    try {
      const res = await getLifecycle(effectiveProjectId);
      if ((res as any)?.success === false) throw new Error('Failed to load lifecycle');
      setData(res);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load lifecycle');
    } finally {
      setLoading(false);
    }
  }, [effectiveProjectId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!effectiveProjectId) return;
    let es: EventSource | null = null;
    try {
      es = openLifecycleStream(effectiveProjectId);
      es.addEventListener('snapshot', (ev: MessageEvent) => {
        try { setData(JSON.parse(ev.data)); setLive(true); } catch {}
      });
      es.addEventListener('update', (ev: MessageEvent) => {
        try { setData(JSON.parse(ev.data)); setLive(true); } catch {}
      });
      es.addEventListener('heartbeat', () => setLive(true));
      es.onerror = () => setLive(false);
    } catch { setLive(false); }
    return () => { es?.close(); };
  }, [effectiveProjectId]);

  const recompute = async () => {
    try {
      await recomputeLifecycle(effectiveProjectId);
      await load();
      message.success('Lifecycle recomputed');
    } catch (e: any) {
      message.error(e?.message || 'Recompute failed');
    }
  };

  if (loading) {
    return <Card><Skeleton active /></Card>;
  }

  if (error || !data) {
    return <Alert type="warning" message={error || 'No lifecycle data available'} />;
  }

  const { state, stages, tasks } = data;
  const currentStage = state.stage as LifecycleStage;
  const draftRing = ring(state.draft_complete, state.draft_total);
  const preRing = ring(state.pre_screen_complete, state.pre_screen_total);
  const vvbRing = ring(state.vvb_complete, state.vvb_total);
  const verRing = ring(state.verification_complete, state.verification_total);

  const ringCards: Array<{ key: LifecycleStage; label: string; pct: number }> = [
    { key: 'draft', label: 'Draft', pct: draftRing },
    { key: 'pre_screen', label: 'Pre-screen', pct: preRing },
    { key: 'vvb_review', label: 'VVB review', pct: vvbRing },
    { key: 'validated', label: 'Validated', pct: currentStage === 'validated' || STAGE_ORDER.indexOf(currentStage) > STAGE_ORDER.indexOf('validated') ? 100 : 0 },
  ];

  return (
    <Card
      bodyStyle={{ padding: 16 }}
      title={
        <Space size={12}>
          <Title level={4} style={{ margin: 0 }}>Validation Progress</Title>
          <Tag color="orange">{STAGE_LABELS[currentStage]}</Tag>
          <Tooltip title={live ? 'Realtime stream connected' : 'Realtime stream disconnected - showing last snapshot'}>
            <Badge status={live ? 'processing' : 'default'} text={<Text type={live ? 'success' : 'secondary'}><WifiOutlined /> {live ? 'Live' : 'Offline'}</Text>} />
          </Tooltip>
        </Space>
      }
      extra={<Button icon={<ReloadOutlined />} onClick={recompute}>Recompute</Button>}
    >
      {/* Summary rings */}
      <Row gutter={[16, 16]}>
        {ringCards.map((r) => (
          <Col xs={12} md={6} key={r.key}>
            <Card size="small" style={{ textAlign: 'center', borderColor: stageColor(r.key, currentStage) }}>
              <Progress
                type="circle"
                percent={r.pct}
                size={compact ? 80 : 110}
                strokeColor={stageColor(r.key, currentStage)}
                format={(p) => <span style={{ fontSize: 16, fontWeight: 700 }}>{p}%</span>}
              />
              <div style={{ marginTop: 8, fontWeight: 600 }}>{r.label}</div>
            </Card>
          </Col>
        ))}
      </Row>

      {/* Sub-task rollup per stage */}
      <div style={{ marginTop: 20 }}>
        <Row gutter={[16, 16]}>
          {(['draft', 'pre_screen', 'vvb_review'] as LifecycleStage[]).map((stage) => {
            const stageData = stages[stage];
            if (!stageData) return null;
            return (
              <Col xs={24} md={8} key={stage}>
                <Card size="small" title={<Space><span style={{ fontWeight: 600 }}>{STAGE_LABELS[stage]}</span><Tag color={stageData.complete ? 'green' : 'default'}>{stageData.current}/{stageData.total}</Tag></Space>}>
                  {stageData.tasks.length === 0 ? (
                    <Empty description={<Text type="secondary">No tasks</Text>} image={Empty.PRESENTED_IMAGE_SIMPLE} />
                  ) : (
                    <List
                      size="small"
                      dataSource={stageData.tasks}
                      renderItem={(t) => (
                        <List.Item
                          actions={[
                            onNavigateToTask ? (
                              <Button key="go" type="link" size="small" onClick={() => onNavigateToTask(t)}>
                                Open <RightOutlined />
                              </Button>
                            ) : <span key="none" />
                          ]}
                        >
                          <List.Item.Meta
                            avatar={taskIcon(t.status)}
                            title={
                              <Space size={6} wrap>
                                <span>{t.title}</span>
                                {t.progress_total > 1 && (
                                  <Tag>{t.progress_current}/{t.progress_total}</Tag>
                                )}
                                {t.status === 'blocked' && t.blocked_reason && (
                                  <Tag color="red" style={{ maxWidth: 200, whiteSpace: 'normal' }}>{t.blocked_reason}</Tag>
                                )}
                              </Space>
                            }
                            description={t.description}
                          />
                        </List.Item>
                      )}
                    />
                  )}
                </Card>
              </Col>
            );
          })}
        </Row>
      </div>

      {/* Open issues summary */}
      {state.open_issues > 0 && (
        <Alert
          style={{ marginTop: 16 }}
          type="warning"
          showIcon
          message={`${state.open_issues} open issue(s) from reviewers`}
          description="Resolve these to allow the project to advance."
        />
      )}

      <Paragraph type="secondary" style={{ marginTop: 12, fontSize: 12 }}>
        Lifecycle is computed from MinRV state + Isometric webhook events. Last stage change: {state.last_stage_change_at ? new Date(state.last_stage_change_at).toLocaleString() : '—'}
      </Paragraph>
    </Card>
  );
};

export default ValidationProgress;
