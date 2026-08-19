/**
 * ComplianceGate - Phase 6
 *
 * Per-step gate that hits the compliance engine (ISO000000.yml driven),
 * shows pass / warn / fail rules, and exposes a "Re-evaluate" action. Used
 * inline in the stepper so users cannot advance when a hard rule fails.
 */

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Card, Space, Tag, Typography, Button, List, Tooltip, Alert, Progress, Empty,
  message, Collapse,
} from "antd";
import {
  SafetyCertificateOutlined, CheckCircleTwoTone, WarningTwoTone,
  CloseCircleTwoTone, ReloadOutlined,
} from "@ant-design/icons";
import {
  evaluateCompliance, getLatestComplianceReport,
} from "../../services/api/parityAPI";

const { Title, Text, Paragraph } = Typography;

interface RuleResult {
  id: string;
  title: string;
  severity: 'error' | 'warning' | 'info';
  status: 'pass' | 'fail' | 'not_evaluated';
  message?: string;
  evidence?: any;
  category?: string;
}

interface ComplianceReport {
  id: string;
  methodology: string;
  scope: string;
  score: number;
  total_rules: number;
  passed: number;
  failed: number;
  warnings: number;
  hard_block: boolean;
  rules: RuleResult[];
  created_at: string;
}

interface Props {
  projectId?: string;
  scope?: string;
  methodology?: string;
  /** Called with boolean hardBlock whenever the gate state changes. */
  onGateChange?: (hardBlock: boolean, report?: ComplianceReport) => void;
  compact?: boolean;
}

const SEVERITY_ICON = {
  error: <CloseCircleTwoTone twoToneColor="#ff4d4f" />,
  warning: <WarningTwoTone twoToneColor="#faad14" />,
  info: <CheckCircleTwoTone twoToneColor="#52c41a" />,
};

const ComplianceGate: React.FC<Props> = ({
  projectId, scope = 'pre_screen', methodology = 'ISO000000', onGateChange, compact,
}) => {
  const effective = useMemo(
    () => projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : ''),
    [projectId],
  );

  const [report, setReport] = useState<ComplianceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);

  const fetchLatest = useCallback(async () => {
    if (!effective) { setLoading(false); return; }
    setLoading(true);
    try {
      const res = await getLatestComplianceReport(effective, scope);
      const rep = res?.report || null;
      setReport(rep);
      onGateChange?.(!!rep?.hard_block, rep);
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [effective, scope, onGateChange]);

  useEffect(() => { fetchLatest(); }, [fetchLatest]);

  const evaluate = async () => {
    if (!effective) { message.warning('Select a project first'); return; }
    setEvaluating(true);
    try {
      const res = await evaluateCompliance(effective, { methodology, scope });
      const rep = res?.report || null;
      setReport(rep);
      onGateChange?.(!!rep?.hard_block, rep);
      message.success(rep?.hard_block ? 'Evaluation complete — hard rules failed' : 'Evaluation passed');
    } catch (e: any) {
      message.error(e?.message || 'Evaluation failed');
    } finally {
      setEvaluating(false);
    }
  };

  const byCategory = useMemo(() => {
    const groups: Record<string, RuleResult[]> = {};
    (report?.rules || []).forEach(r => {
      const cat = r.category || 'general';
      groups[cat] = groups[cat] || [];
      groups[cat].push(r);
    });
    return groups;
  }, [report]);

  const statusTag = (() => {
    if (!report) return <Tag color="default">Not evaluated</Tag>;
    if (report.hard_block) return <Tag color="red" icon={<CloseCircleTwoTone twoToneColor="#ff4d4f" />}>Blocked</Tag>;
    if (report.warnings > 0) return <Tag color="orange" icon={<WarningTwoTone twoToneColor="#faad14" />}>Warnings</Tag>;
    return <Tag color="green" icon={<CheckCircleTwoTone twoToneColor="#52c41a" />}>All rules pass</Tag>;
  })();

  const scorePct = report ? Math.round((report.score || 0) * 100) / 100 : 0;

  return (
    <Card
      size={compact ? 'small' : 'default'}
      title={
        <Space>
          <SafetyCertificateOutlined />
          <Title level={compact ? 5 : 4} style={{ margin: 0 }}>
            Compliance — {methodology} / {scope.replace('_', ' ')}
          </Title>
          {statusTag}
        </Space>
      }
      extra={
        <Space>
          {report && (
            <Tooltip title={`${report.passed}/${report.total_rules} rules passed`}>
              <Progress
                type="circle"
                size={compact ? 40 : 56}
                percent={scorePct}
                strokeColor={report.hard_block ? '#ff4d4f' : report.warnings > 0 ? '#faad14' : '#52c41a'}
                format={() => `${scorePct}%`}
              />
            </Tooltip>
          )}
          <Button icon={<ReloadOutlined />} onClick={evaluate} loading={evaluating} type="primary">
            Re-evaluate
          </Button>
        </Space>
      }
      loading={loading && !report}
    >
      {!report && !loading && (
        <Empty description={<Paragraph>No compliance snapshot yet. Click <b>Re-evaluate</b> to run the rules now.</Paragraph>} />
      )}

      {report?.hard_block && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message="Advancement blocked"
          description="One or more hard rules from the methodology must pass before this step can be completed."
        />
      )}

      {report && (
        <Collapse
          defaultActiveKey={Object.keys(byCategory)}
          items={Object.entries(byCategory).map(([cat, rules]) => {
            const failed = rules.filter(r => r.status === 'fail' && r.severity === 'error').length;
            const warn = rules.filter(r => r.status === 'fail' && r.severity === 'warning').length;
            return {
              key: cat,
              label: (
                <Space>
                  <strong style={{ textTransform: 'capitalize' }}>{cat.replace(/_/g, ' ')}</strong>
                  <Tag>{rules.length}</Tag>
                  {failed > 0 && <Tag color="red">{failed} failed</Tag>}
                  {warn > 0 && <Tag color="orange">{warn} warnings</Tag>}
                </Space>
              ),
              children: (
                <List
                  size="small"
                  dataSource={rules}
                  renderItem={r => (
                    <List.Item>
                      <List.Item.Meta
                        avatar={SEVERITY_ICON[r.severity] || SEVERITY_ICON.info}
                        title={
                          <Space>
                            <span>{r.title}</span>
                            <Tag color={
                              r.status === 'pass' ? 'green' :
                              r.severity === 'error' ? 'red' :
                              r.severity === 'warning' ? 'orange' : 'default'
                            }>
                              {r.status === 'pass' ? 'Pass' : r.severity}
                            </Tag>
                          </Space>
                        }
                        description={r.message}
                      />
                    </List.Item>
                  )}
                />
              ),
            };
          })}
        />
      )}

      {report && !compact && (
        <Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
          Snapshot from {new Date(report.created_at).toLocaleString()} · {report.passed} pass · {report.failed} fail · {report.warnings} warnings
        </Text>
      )}
    </Card>
  );
};

export default ComplianceGate;
