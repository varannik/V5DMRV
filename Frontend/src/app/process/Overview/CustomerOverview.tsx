/**
 * CustomerOverview - Phase 10
 *
 * Mirrors Certify's customer-facing "Overview" screen inside MinRV.
 * Aggregates lifecycle state, open issues, compliance snapshot, and
 * credit totals; offers "Why is this blocked?" drill-downs and a
 * notifications feed backed by the SSE stream + lifecycle events.
 */

"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Card, Row, Col, Typography, Space, Tag, Progress, List, Avatar, Button,
  Statistic, Timeline, Divider, Badge, Drawer, Empty, Alert, Tooltip, message,
} from "antd";
import {
  ProjectOutlined, CheckCircleTwoTone, ExclamationCircleTwoTone,
  BellOutlined, ArrowRightOutlined, SafetyCertificateOutlined,
  WarningTwoTone, RiseOutlined, HistoryOutlined,
} from "@ant-design/icons";
import {
  getLifecycle, listLifecycleEvents, listIssues,
  getLatestComplianceReport, STAGE_LABELS, STAGE_ORDER,
  LifecycleResponse, LifecycleStage,
} from "../../services/api/parityAPI";
import LiveBadge from "../../components/LiveBadge";

const { Title, Text, Paragraph } = Typography;

interface Props { projectId?: string }

const CustomerOverview: React.FC<Props> = ({ projectId }) => {
  const effective = useMemo(
    () => projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : ''),
    [projectId],
  );

  const [lifecycle, setLifecycle] = useState<LifecycleResponse | null>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [issues, setIssues] = useState<any[]>([]);
  const [compliance, setCompliance] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [blockedDrawer, setBlockedDrawer] = useState(false);
  const [notifDrawer, setNotifDrawer] = useState(false);

  const load = useCallback(async () => {
    if (!effective) { setLoading(false); return; }
    setLoading(true);
    try {
      const [lc, ev, iss, cp] = await Promise.allSettled([
        getLifecycle(effective),
        listLifecycleEvents(effective, 40),
        listIssues(effective),
        getLatestComplianceReport(effective, 'pre_screen'),
      ]);
      if (lc.status === 'fulfilled') setLifecycle(lc.value);
      if (ev.status === 'fulfilled') setEvents(ev.value?.events || []);
      if (iss.status === 'fulfilled') setIssues(iss.value?.issues || []);
      if (cp.status === 'fulfilled') setCompliance(cp.value?.report || null);
    } catch (e: any) {
      message.error(e?.message || 'Failed to load overview');
    } finally {
      setLoading(false);
    }
  }, [effective]);

  useEffect(() => { load(); }, [load]);

  const onStream = useCallback((ev: any) => {
    if (ev?.type === 'update' && ev?.data) setLifecycle(ev.data);
    if (ev?.type === 'event') setEvents(prev => [ev.data, ...prev].slice(0, 40));
  }, []);

  const stagePct = (stage: LifecycleStage): number => {
    if (!lifecycle) return 0;
    const s = lifecycle.stages?.[stage];
    if (!s || !s.total) return 0;
    return Math.round((s.current / s.total) * 100);
  };

  const currentStage = lifecycle?.state.stage;
  const openIssues = issues.filter(i => i.status === 'open' || i.status === 'pending_reply').length;

  const blockingTasks = useMemo(() => {
    if (!lifecycle) return [];
    return (lifecycle.tasks || []).filter(t => t.status === 'blocked');
  }, [lifecycle]);

  const failedRules = useMemo(() =>
    (compliance?.rules || []).filter((r: any) => r.status === 'fail' && r.severity === 'error')
  , [compliance]);

  if (!effective) return <Alert type="warning" message="Select a project to view the overview." />;

  return (
    <div style={{ padding: 8 }}>
      <Row gutter={[16, 16]} align="middle" style={{ marginBottom: 16 }}>
        <Col flex="auto">
          <Space direction="vertical" size={4}>
            <Title level={3} style={{ margin: 0 }}>
              <ProjectOutlined style={{ color: '#ff9a44', marginRight: 8 }} />
              Project Overview
            </Title>
            <Space>
              <Text type="secondary">Stage:</Text>
              <Tag color="orange" style={{ fontWeight: 600 }}>
                {currentStage ? STAGE_LABELS[currentStage] : '—'}
              </Tag>
              <LiveBadge projectId={effective} onEvent={onStream} />
            </Space>
          </Space>
        </Col>
        <Col>
          <Space>
            <Badge count={openIssues} offset={[-4, 6]}>
              <Button icon={<BellOutlined />} onClick={() => setNotifDrawer(true)}>Notifications</Button>
            </Badge>
            {blockingTasks.length + failedRules.length > 0 && (
              <Button type="primary" danger icon={<WarningTwoTone twoToneColor="#ff4d4f" />} onClick={() => setBlockedDrawer(true)}>
                Why is this blocked?
              </Button>
            )}
          </Space>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} md={6}>
          <Card>
            <Statistic
              title="Open issues"
              value={openIssues}
              prefix={<ExclamationCircleTwoTone twoToneColor="#ff4d4f" />}
            />
          </Card>
        </Col>
        <Col xs={24} md={6}>
          <Card>
            <Statistic
              title="Expected credits"
              value={lifecycle?.state.expected_credits ?? 0}
              prefix={<RiseOutlined style={{ color: '#52c41a' }} />}
            />
          </Card>
        </Col>
        <Col xs={24} md={6}>
          <Card>
            <Statistic
              title="Issued credits"
              value={lifecycle?.state.issued_credits ?? 0}
              prefix={<CheckCircleTwoTone twoToneColor="#52c41a" />}
            />
          </Card>
        </Col>
        <Col xs={24} md={6}>
          <Card>
            <Statistic
              title="Compliance score"
              value={compliance?.score ? Math.round(compliance.score) : 0}
              suffix="%"
              prefix={<SafetyCertificateOutlined style={{ color: compliance?.hard_block ? '#ff4d4f' : '#52c41a' }} />}
            />
          </Card>
        </Col>
      </Row>

      <Card
        style={{ marginTop: 16 }}
        title={<Space><Text strong>Lifecycle progress</Text></Space>}
        loading={loading && !lifecycle}
      >
        <Row gutter={[16, 16]}>
          {STAGE_ORDER.map(stage => (
            <Col xs={12} md={Math.floor(24 / STAGE_ORDER.length) || 4} key={stage}>
              <Tooltip title={STAGE_LABELS[stage]}>
                <div style={{ textAlign: 'center' }}>
                  <Progress
                    type="circle"
                    size={80}
                    percent={stagePct(stage)}
                    strokeColor={stage === currentStage ? '#ff9a44' : '#52c41a'}
                  />
                  <div style={{ marginTop: 6, fontSize: 12, fontWeight: 600 }}>
                    {STAGE_LABELS[stage]}
                  </div>
                </div>
              </Tooltip>
            </Col>
          ))}
        </Row>
      </Card>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} md={12}>
          <Card title={<Space><HistoryOutlined /> Recent activity</Space>}>
            {events.length === 0 && <Empty description="No activity yet" />}
            <Timeline
              items={events.slice(0, 8).map(e => ({
                color: e.event_type?.startsWith('webhook.') ? 'blue' : 'green',
                children: (
                  <Space direction="vertical" size={0}>
                    <strong>{(e.event_type || '').replace(/_/g, ' ')}</strong>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {new Date(e.created_at).toLocaleString()}
                      {e.stage_from && e.stage_to && ` · ${e.stage_from} → ${e.stage_to}`}
                    </Text>
                  </Space>
                ),
              }))}
            />
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title={<Space><ExclamationCircleTwoTone twoToneColor="#ff4d4f" /> Open issues</Space>}>
            {issues.length === 0 && <Empty description="No open issues" />}
            <List
              size="small"
              dataSource={issues.slice(0, 8)}
              renderItem={i => (
                <List.Item>
                  <List.Item.Meta
                    avatar={<Avatar style={{ backgroundColor: '#ff9a44' }}>{(i.title || '?')[0]}</Avatar>}
                    title={<Space><strong>{i.title}</strong><Tag>{i.severity}</Tag></Space>}
                    description={<Text type="secondary">{new Date(i.created_at).toLocaleString()}</Text>}
                  />
                </List.Item>
              )}
            />
          </Card>
        </Col>
      </Row>

      <Drawer
        title="Why is this project blocked?"
        open={blockedDrawer}
        onClose={() => setBlockedDrawer(false)}
        width={520}
      >
        {blockingTasks.length === 0 && failedRules.length === 0 && (
          <Alert type="success" message="Nothing is blocking advancement right now." showIcon />
        )}

        {blockingTasks.length > 0 && (
          <>
            <Title level={5}><WarningTwoTone twoToneColor="#faad14" /> Blocked tasks</Title>
            <List
              size="small"
              dataSource={blockingTasks}
              renderItem={t => (
                <List.Item>
                  <List.Item.Meta
                    title={<Space><strong>{t.title}</strong><Tag color="red">blocked</Tag></Space>}
                    description={t.blocked_reason || 'No reason provided'}
                  />
                  {t.deep_link && (
                    <Button size="small" icon={<ArrowRightOutlined />} href={t.deep_link} target="_blank">
                      Resolve
                    </Button>
                  )}
                </List.Item>
              )}
            />
            <Divider />
          </>
        )}

        {failedRules.length > 0 && (
          <>
            <Title level={5}><SafetyCertificateOutlined /> Failing compliance rules</Title>
            <List
              size="small"
              dataSource={failedRules}
              renderItem={(r: any) => (
                <List.Item>
                  <List.Item.Meta
                    title={<Space><strong>{r.title}</strong><Tag color="red">{r.severity}</Tag></Space>}
                    description={r.message}
                  />
                </List.Item>
              )}
            />
          </>
        )}
      </Drawer>

      <Drawer
        title={<Space><BellOutlined /> Notifications</Space>}
        open={notifDrawer}
        onClose={() => setNotifDrawer(false)}
        width={460}
      >
        {events.length === 0 && <Empty description="No notifications yet" />}
        <List
          size="small"
          dataSource={events}
          renderItem={e => (
            <List.Item>
              <List.Item.Meta
                title={(e.event_type || '').replace(/_/g, ' ')}
                description={<Text type="secondary">{new Date(e.created_at).toLocaleString()}</Text>}
              />
            </List.Item>
          )}
        />
      </Drawer>
    </div>
  );
};

export default CustomerOverview;
