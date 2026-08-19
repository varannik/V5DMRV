/**
 * VerificationProgress - Phase 1 / Phase 8
 *
 * Companion to ValidationProgress. Shows the monitoring-period ->
 * verification -> issuance ring once a project has reached the
 * "Validated" state.
 */

"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Card, Progress, Space, Tag, Typography, Row, Col, Timeline, Skeleton, Alert } from "antd";
import {
  AuditOutlined, TrophyOutlined, SafetyCertificateOutlined,
} from "@ant-design/icons";
import { getLifecycle, STAGE_LABELS, STAGE_ORDER, type LifecycleStage, type LifecycleResponse } from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;

interface Props {
  projectId?: string;
}

const VerificationProgress: React.FC<Props> = ({ projectId }) => {
  const effective = useMemo(() =>
    projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : '')
  , [projectId]);
  const [data, setData] = useState<LifecycleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!effective) { setError('Select a project first'); setLoading(false); return; }
      try {
        const res = await getLifecycle(effective);
        if (mounted) setData(res);
      } catch (e: any) {
        if (mounted) setError(e?.message || 'Failed to load');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [effective]);

  if (loading) return <Card><Skeleton active /></Card>;
  if (error || !data) return <Alert type="warning" message={error || 'No verification data'} />;

  const { state, stages } = data;
  const stageIdx = STAGE_ORDER.indexOf(state.stage as LifecycleStage);
  const verPct = state.verification_total > 0 ? Math.round((state.verification_complete / state.verification_total) * 100) : 0;
  const issuanceReached = stageIdx >= STAGE_ORDER.indexOf('issued');
  const verifiedReached = stageIdx >= STAGE_ORDER.indexOf('verified');
  const awaitingReached = stageIdx >= STAGE_ORDER.indexOf('awaiting_verification');

  return (
    <Card
      title={
        <Space>
          <Title level={4} style={{ margin: 0 }}>Verification & Issuance</Title>
          <Tag color="orange">{STAGE_LABELS[state.stage as LifecycleStage]}</Tag>
        </Space>
      }
    >
      <Row gutter={[16, 16]}>
        <Col xs={24} md={8}>
          <Card size="small" title={<Space><AuditOutlined /> Awaiting verification</Space>}>
            <Progress
              type="circle"
              percent={awaitingReached ? 100 : 0}
              strokeColor="#1677ff"
              size={120}
            />
            <Paragraph style={{ marginTop: 10 }}>
              GHG statement {awaitingReached ? 'submitted' : 'pending submission'} to Isometric.
            </Paragraph>
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small" title={<Space><SafetyCertificateOutlined /> Verified</Space>}>
            <Progress
              type="circle"
              percent={verifiedReached ? 100 : verPct}
              strokeColor="#722ed1"
              size={120}
            />
            <Paragraph style={{ marginTop: 10 }}>
              {verifiedReached ? 'VVB has signed off on the GHG statement.' : 'Awaiting VVB verification of submitted GHG statement.'}
            </Paragraph>
          </Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small" title={<Space><TrophyOutlined /> Issued</Space>}>
            <Progress
              type="circle"
              percent={issuanceReached ? 100 : 0}
              strokeColor="#52c41a"
              size={120}
            />
            <Paragraph style={{ marginTop: 10 }}>
              {issuanceReached ? 'Carbon credits issued on registry.' : 'Awaiting credit issuance on registry.'}
            </Paragraph>
          </Card>
        </Col>
      </Row>

      <div style={{ marginTop: 24 }}>
        <Title level={5}>Monitoring-period tasks</Title>
        <Timeline
          items={[
            {
              color: awaitingReached ? 'green' : 'gray',
              children: <>
                <Text strong>GHG statement submitted</Text>
                <br />
                <Text type="secondary">Submitted to Isometric Certify for the current monitoring period.</Text>
              </>
            },
            {
              color: verifiedReached ? 'green' : 'gray',
              children: <>
                <Text strong>Verification complete</Text>
                <br />
                <Text type="secondary">VVB verification report accepted by Isometric.</Text>
              </>
            },
            {
              color: issuanceReached ? 'green' : 'gray',
              children: <>
                <Text strong>Credits issued</Text>
                <br />
                <Text type="secondary">Carbon credit batch minted on the registry.</Text>
              </>
            },
          ]}
        />
      </div>
    </Card>
  );
};

export default VerificationProgress;
