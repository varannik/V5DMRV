/**
 * ProjectDesignQuestionnaire — hardened
 *
 * Native 62-item Certify project-design workspace. Beyond the raw form this
 * page also provides:
 *   • Per-item "Copy value + open on Certify" deep-link chip for every
 *     answer Certify's API does not accept yet (needs_manual_sync).
 *   • Inline evidence picker that reads already-uploaded Isometric sources
 *     instead of re-typing source IDs.
 *   • Reviewer workflow — approve / request-changes with a note, mirrored
 *     into the Issues Inbox automatically.
 *   • Prefill button that hydrates the obvious overlap fields (project
 *     name, description, lat/lon, methodology) from the project record.
 *   • CSV export that produces a Certify-ready dossier for VVBs or the
 *     manual Certify paste flow.
 *   • Dormant outbound sync — when ISOMETRIC_DESIGN_SYNC is flipped on, each
 *     save pushes to Certify and the UI promotes the status chip to Synced
 *     with zero code change.
 */

"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Card, Typography, Collapse, Form, Input, InputNumber, Select, Modal,
  Checkbox, Progress, Space, Tag, Button, Tooltip, message, Alert, Row, Col,
} from "antd";
import {
  FileTextOutlined, SaveOutlined, LinkOutlined, CheckCircleTwoTone,
  CopyOutlined, DownloadOutlined, ThunderboltOutlined, AuditOutlined,
  CloseCircleOutlined, ReloadOutlined, CheckSquareOutlined,
} from "@ant-design/icons";
import {
  getProjectDesignTemplate, getProjectDesignAnswers, upsertProjectDesignAnswer,
  bulkUpsertProjectDesignAnswers, approveProjectDesignAnswer,
  approveAllProjectDesignAnswers, requestProjectDesignChanges,
  prefillProjectDesign, downloadProjectDesignCSV,
} from "../../services/api/parityAPI";
import { getIsometricSources } from "../../services/api/isometricAPI";

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

type AnswerType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'multiselect' | 'boolean' | 'evidence';

interface TemplateItem {
  section: string;
  key: string;
  label: string;
  type: AnswerType;
  required?: boolean;
  defaultValue?: any;
}

interface Answer {
  question_key: string;
  answer_value: any;
  evidence_source_ids?: string[];
  sync_status: 'draft' | 'synced' | 'approved' | 'rejected' | 'needs_manual_sync';
  reviewer_status?: 'pending' | 'approved' | 'changes_requested' | null;
  reviewer_note?: string | null;
  reviewer_email?: string | null;
  answered_by?: string | null;
  certify_deep_link?: string | null;
  isometric_item_id?: string | null;
  last_sync_error?: string | null;
  last_sync_attempt_at?: string | null;
  section: string;
}

interface IsometricSource {
  id: string;
  title?: string;
  name?: string;
  filename?: string;
  category?: string;
}

const PATHWAY_OPTIONS = [
  'in_situ_mineralization', 'enhanced_weathering', 'biochar',
  'direct_air_capture', 'ocean_alkalinity', 'other',
];
const GEOCHEM_METHODS = ['TGA', 'XRD', 'FTIR', 'TCA'];

const ProjectDesignQuestionnaire: React.FC<{ projectId?: string }> = ({ projectId }) => {
  const effective = useMemo(() =>
    projectId || (typeof window !== 'undefined' ? localStorage.getItem('selectedProjectId') || '' : '')
  , [projectId]);

  const [template, setTemplate] = useState<TemplateItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [dirty, setDirty] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sources, setSources] = useState<IsometricSource[]>([]);
  const [syncEnabled, setSyncEnabled] = useState(false);
  const [rejectModal, setRejectModal] = useState<{ open: boolean; key?: string; label?: string; note?: string }>({ open: false });
  const [activeSections, setActiveSections] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!effective) { setLoading(false); return; }
    setLoading(true);
    try {
      const [tplRes, ansRes] = await Promise.all([
        getProjectDesignTemplate('ISO000000'),
        getProjectDesignAnswers(effective),
      ]);
      setTemplate(tplRes?.items || []);
      setSyncEnabled(!!tplRes?.syncEnabled);
      const map: Record<string, Answer> = {};
      (ansRes?.answers || []).forEach((a: any) => {
        // JSONB is already auto-parsed by node-postgres: a.answer_value is
        // a native JS value (string / number / object / array / bool). The
        // only case where we still need to unwrap is if an older row was
        // double-stringified — then it's a string that *parses* as JSON.
        let value = a.answer_value;
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (trimmed && (trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('"'))) {
            try { value = JSON.parse(trimmed); } catch { /* keep raw string */ }
          }
        }
        map[a.question_key] = { ...a, answer_value: value };
      });
      setAnswers(map);
    } catch (e: any) {
      message.error(e?.message || 'Failed to load questionnaire');
    } finally {
      setLoading(false);
    }
  }, [effective]);

  useEffect(() => { load(); }, [load]);

  // Best-effort load of Isometric evidence sources for the picker. Failing
  // silently is fine — the evidence field still accepts free-text.
  useEffect(() => {
    (async () => {
      try {
        const res = await getIsometricSources();
        const items = res?.data || res?.sources || res?.results || res || [];
        setSources(Array.isArray(items) ? items : []);
      } catch { /* sources are optional */ }
    })();
  }, []);

  const sections = useMemo(() => {
    const bySection: Record<string, TemplateItem[]> = {};
    for (const item of template) {
      bySection[item.section] = bySection[item.section] || [];
      bySection[item.section].push(item);
    }
    return bySection;
  }, [template]);

  // On first load, open only the first section so the user isn't greeted by
  // 14 expanded accordions. Further expand/collapse is entirely user-driven.
  useEffect(() => {
    const keys = Object.keys(sections);
    if (keys.length && activeSections.length === 0) {
      setActiveSections([keys[0]]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections]);

  const counts = useMemo(() => {
    const total = template.length;
    const answered = template.filter(t => {
      const v = answers[t.key]?.answer_value ?? dirty[t.key];
      if (v == null || v === '') return false;
      if (Array.isArray(v)) return v.length > 0;
      return true;
    }).length;
    const approved = Object.values(answers).filter(a => a.sync_status === 'approved' || a.sync_status === 'synced').length;
    return { total, answered, approved };
  }, [template, answers, dirty]);

  const handleChange = (key: string, value: any) => {
    setDirty(prev => ({ ...prev, [key]: value }));
  };

  const handleEvidenceChange = (key: string, ids: string[]) => {
    setAnswers(prev => ({
      ...prev,
      [key]: { ...(prev[key] || { question_key: key, section: '', sync_status: 'draft', answer_value: '' }), evidence_source_ids: ids },
    }));
    setDirty(prev => ({ ...prev, [`__ev_${key}`]: ids }));
  };

  const saveAll = async () => {
    if (!effective) return;
    const payload = Object.entries(dirty)
      .filter(([k]) => !k.startsWith('__ev_'))
      .map(([key, value]) => {
        const tpl = template.find(t => t.key === key);
        const evidenceSourceIds = dirty[`__ev_${key}`] ?? answers[key]?.evidence_source_ids ?? [];
        return {
          section: tpl?.section,
          questionKey: key,
          questionLabel: tpl?.label,
          answerType: tpl?.type,
          answerValue: value,
          evidenceSourceIds,
          syncStatus: 'draft',
        };
      });
    // Evidence-only updates (no value change) also need a write.
    for (const k of Object.keys(dirty)) {
      if (!k.startsWith('__ev_')) continue;
      const itemKey = k.replace('__ev_', '');
      if (dirty[itemKey] !== undefined) continue;
      const tpl = template.find(t => t.key === itemKey);
      const existing = answers[itemKey];
      if (!existing) continue;
      payload.push({
        section: tpl?.section,
        questionKey: itemKey,
        questionLabel: tpl?.label,
        answerType: tpl?.type,
        answerValue: existing.answer_value,
        evidenceSourceIds: dirty[k],
        syncStatus: 'draft',
      });
    }
    if (payload.length === 0) { message.info('No changes'); return; }
    setSaving(true);
    try {
      await bulkUpsertProjectDesignAnswers(effective, payload);
      message.success(`Saved ${payload.length} answer(s)`);
      setDirty({});
      load();
    } catch (e: any) {
      message.error(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const saveOne = async (key: string) => {
    if (!effective) return;
    const tpl = template.find(t => t.key === key);
    const value = dirty[key] ?? answers[key]?.answer_value;
    const evidenceSourceIds = dirty[`__ev_${key}`] ?? answers[key]?.evidence_source_ids ?? [];
    if (value == null && (!evidenceSourceIds || evidenceSourceIds.length === 0)) return;
    try {
      await upsertProjectDesignAnswer(effective, {
        section: tpl?.section,
        questionKey: key,
        questionLabel: tpl?.label,
        answerType: tpl?.type,
        answerValue: value,
        evidenceSourceIds,
      });
      message.success('Saved');
      setDirty(prev => { const n = { ...prev }; delete n[key]; delete n[`__ev_${key}`]; return n; });
      load();
    } catch (e: any) {
      message.error(e?.message || 'Save failed');
    }
  };

  const handlePrefill = async () => {
    if (!effective) return;
    try {
      const r = await prefillProjectDesign(effective);
      if (r?.prefilled > 0) {
        message.success(`Pre-filled ${r.prefilled} field${r.prefilled === 1 ? '' : 's'} from your project setup`);
      } else {
        message.info('No prefillable fields were missing');
      }
      load();
    } catch (e: any) {
      message.error(e?.message || 'Prefill failed');
    }
  };

  const handleExport = async () => {
    if (!effective) return;
    try {
      await downloadProjectDesignCSV(effective);
      message.success('Exported Certify-ready CSV');
    } catch (e: any) {
      message.error(e?.message || 'Export failed');
    }
  };

  const handleApprove = async (key: string) => {
    if (!effective) return;
    try {
      await approveProjectDesignAnswer(effective, key);
      message.success('Approved');
      load();
    } catch (e: any) {
      message.error(e?.message || 'Approve failed');
    }
  };

  const handleApproveAll = () => {
    if (!effective) return;
    const pendingCount = Object.values(answers).filter(a => {
      if (a.sync_status === 'approved') return false;
      const v = a.answer_value;
      if (v == null || v === '') return false;
      if (Array.isArray(v)) return v.length > 0;
      return true;
    }).length;

    if (pendingCount === 0) {
      message.info('Nothing to approve — every answered item is already approved.');
      return;
    }

    // Warn on unsaved edits, since approve-all runs against the DB only.
    const hasUnsaved = Object.keys(dirty).length > 0;

    Modal.confirm({
      title: `Approve ${pendingCount} answer${pendingCount === 1 ? '' : 's'}?`,
      icon: <CheckSquareOutlined style={{ color: '#52c41a' }} />,
      content: (
        <div>
          <p style={{ marginTop: 0 }}>
            This marks every answered item that isn't already approved as <strong>Approved</strong>,
            stamps your email as the reviewer, and clears any prior "changes requested" notes.
          </p>
          {hasUnsaved && (
            <Alert
              type="warning"
              showIcon
              message="You have unsaved edits"
              description={`Approve-all runs against the database — save your changes first (${Object.keys(dirty).length} pending) or they won't be approved.`}
              style={{ marginTop: 8 }}
            />
          )}
        </div>
      ),
      okText: 'Approve all',
      okButtonProps: { type: 'primary' },
      cancelText: 'Cancel',
      onOk: async () => {
        try {
          const r = await approveAllProjectDesignAnswers(effective, true);
          message.success(`Approved ${r?.approved ?? 0} answer${r?.approved === 1 ? '' : 's'}`);
          load();
        } catch (e: any) {
          message.error(e?.message || 'Approve-all failed');
        }
      },
    });
  };

  const handleRequestChanges = async () => {
    const key = rejectModal.key;
    const note = (rejectModal.note || '').trim();
    if (!effective || !key) return;
    if (!note) { message.warning('Please describe what needs to change'); return; }
    try {
      await requestProjectDesignChanges(effective, key, note);
      message.success('Changes requested — logged to Issues Inbox');
      setRejectModal({ open: false });
      load();
    } catch (e: any) {
      message.error(e?.message || 'Request failed');
    }
  };

  const copyValue = async (key: string) => {
    const value = answers[key]?.answer_value ?? dirty[key];
    const serialised = value == null ? '' : (typeof value === 'string' ? value : JSON.stringify(value));
    try {
      await navigator.clipboard.writeText(serialised);
      message.success(`Copied "${answers[key]?.question_key || key}" to clipboard`);
    } catch {
      message.error('Clipboard blocked by browser');
    }
  };

  const renderInput = (item: TemplateItem) => {
    const value = dirty[item.key] ?? answers[item.key]?.answer_value;
    const onChange = (v: any) => handleChange(item.key, v);
    switch (item.type) {
      case 'textarea':
        return <TextArea rows={3} value={value || ''} onChange={e => onChange(e.target.value)} />;
      case 'number':
        return <InputNumber style={{ width: '100%' }} value={value} onChange={(v) => onChange(v)} />;
      case 'date':
        return <Input type="date" value={value || ''} onChange={e => onChange(e.target.value)} />;
      case 'boolean':
        return <Checkbox checked={!!value} onChange={e => onChange(e.target.checked)}>Confirmed</Checkbox>;
      case 'select':
        return (
          <Select
            value={value}
            onChange={onChange}
            options={PATHWAY_OPTIONS.map(v => ({ value: v, label: v }))}
            placeholder="Select pathway"
          />
        );
      case 'multiselect':
        return (
          <Select
            mode="multiple"
            value={value || []}
            onChange={onChange}
            options={GEOCHEM_METHODS.map(v => ({ value: v, label: v }))}
          />
        );
      case 'evidence':
        return (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Select
              mode="tags"
              tokenSeparators={[',', '\n']}
              placeholder={
                sources.length
                  ? 'Pick uploaded Certify sources, or type a URL / ID and press Enter'
                  : 'Type a URL or source reference and press Enter — or paste multiple, separated by commas'
              }
              value={dirty[`__ev_${item.key}`] ?? answers[item.key]?.evidence_source_ids ?? []}
              onChange={(ids) => handleEvidenceChange(item.key, ids as string[])}
              options={sources.map(s => ({
                value: s.id,
                label: `${s.title || s.name || s.filename || s.id}${s.category ? ` — ${s.category}` : ''}`,
              }))}
              allowClear
              style={{ width: '100%' }}
            />
            <TextArea
              rows={2}
              value={value || ''}
              onChange={e => onChange(e.target.value)}
              placeholder="Narrative / description (what this evidence proves, where it lives, reviewer notes, etc.)"
            />
          </Space>
        );
      default:
        return <Input value={value || ''} onChange={e => onChange(e.target.value)} />;
    }
  };

  const pct = counts.total > 0 ? Math.round((counts.approved / counts.total) * 100) : 0;

  if (!effective) return <Alert type="warning" message="Select a project to start the questionnaire." />;

  return (
    <Card
      loading={loading}
      title={
        <Space wrap>
          <FileTextOutlined />
          <Title level={4} style={{ margin: 0 }}>Project Design Questionnaire</Title>
          <Tag color="orange">{counts.answered}/{counts.total} answered</Tag>
          <Tag color="green">{counts.approved}/{counts.total} approved</Tag>
          {syncEnabled
            ? <Tag color="blue">Live sync to Isometric enabled</Tag>
            : <Tag color="geekblue" icon={<LinkOutlined />}>Manual-sync workflow</Tag>}
        </Space>
      }
      extra={
        <Space wrap>
          <Progress percent={pct} steps={10} strokeColor="#ff9a44" />
          <Tooltip title="Copy overlapping fields from your Project Setup (name, dates, coordinates, methodology)">
            <Button icon={<ThunderboltOutlined />} onClick={handlePrefill}>Prefill</Button>
          </Tooltip>
          <Tooltip title="Download a Certify-ready CSV of every answer, evidence reference and reviewer note">
            <Button icon={<DownloadOutlined />} onClick={handleExport}>Export CSV</Button>
          </Tooltip>
          <Tooltip title="Mark every answered item that isn't already approved as Approved in one step">
            <Button icon={<CheckSquareOutlined />} onClick={handleApproveAll} style={{ borderColor: '#52c41a', color: '#389e0d' }}>
              Approve all
            </Button>
          </Tooltip>
          <Button icon={<ReloadOutlined />} onClick={load}>Refresh</Button>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={saveAll} disabled={Object.keys(dirty).length === 0}>
            Save all changes
          </Button>
        </Space>
      }
    >
      <Paragraph>
        Answer all 62 ISO000000 project-design items. Each save writes to MinRV (source of truth), with an
        audit trail and reviewer workflow. {syncEnabled
          ? <> Outbound sync to Isometric Certify is <strong>live</strong> — approved answers auto-push and
              the status flips to <Tag color="blue">Synced</Tag>. </>
          : <> Isometric Certify does not yet expose a public API for these 62 items; until it does, items with
              content surface the <Tag icon={<LinkOutlined />} color="geekblue">Needs manual sync</Tag> chip with a
              one-click <em>Copy value</em> + deep-link helper so you can finish on Certify in seconds. </>}
      </Paragraph>

      <Space style={{ marginBottom: 12 }} wrap>
        <Button size="small" onClick={() => setActiveSections(Object.keys(sections))}>Expand all</Button>
        <Button size="small" onClick={() => setActiveSections([])}>Collapse all</Button>
      </Space>

      <Collapse
        accordion={false}
        activeKey={activeSections}
        onChange={(keys) => setActiveSections(Array.isArray(keys) ? keys : [keys])}
        items={Object.entries(sections).map(([section, items]) => {
          const sectionApproved = items.filter(it => {
            const s = answers[it.key]?.sync_status;
            return s === 'approved' || s === 'synced';
          }).length;
          return {
            key: section,
            label: (
              <Space>
                <strong>{section}</strong>
                <Tag color={sectionApproved === items.length ? 'green' : 'default'}>{sectionApproved}/{items.length}</Tag>
              </Space>
            ),
            children: (
              <Form layout="vertical">
                <Row gutter={[16, 8]}>
                  {items.map(item => {
                    const current = answers[item.key];
                    const isDirty = dirty[item.key] !== undefined || dirty[`__ev_${item.key}`] !== undefined;
                    const syncStatus = current?.sync_status;
                    const statusTag = (() => {
                      if (syncStatus === 'approved') return <Tag color="green" icon={<CheckCircleTwoTone twoToneColor="#52c41a" />}>Approved</Tag>;
                      if (syncStatus === 'synced') return <Tag color="blue">Synced</Tag>;
                      if (syncStatus === 'rejected') return <Tag color="red">Changes requested</Tag>;
                      if (syncStatus === 'needs_manual_sync') return (
                        <Tooltip title={current?.last_sync_error || "Not exposed by the Isometric API yet — use the deep-link chip to paste into Certify."}>
                          <Tag color="geekblue" icon={<LinkOutlined />}>Needs manual sync</Tag>
                        </Tooltip>
                      );
                      if (current) return <Tag color="default">Draft</Tag>;
                      return <Tag color="default">Unanswered</Tag>;
                    })();

                    const hasValue = (current?.answer_value != null && current.answer_value !== '') || dirty[item.key] !== undefined;
                    const showManualSyncHelpers = hasValue && (syncStatus === 'needs_manual_sync' || (!syncEnabled && syncStatus !== 'approved' && syncStatus !== 'synced'));

                    return (
                      <Col xs={24} md={item.type === 'textarea' || item.type === 'evidence' ? 24 : 12} key={item.key}>
                        <Form.Item
                          label={
                            <Space size={6} wrap>
                              <span>{item.label}</span>
                              {item.required && <Tag color="red">Required</Tag>}
                              {statusTag}
                              {current?.reviewer_note && syncStatus === 'rejected' && (
                                <Tooltip title={current.reviewer_note}>
                                  <Tag color="red">Reviewer note</Tag>
                                </Tooltip>
                              )}
                            </Space>
                          }
                        >
                          {renderInput(item)}

                          <Space size={4} wrap style={{ marginTop: 6 }}>
                            {isDirty && (
                              <Button size="small" type="link" icon={<SaveOutlined />} onClick={() => saveOne(item.key)} style={{ padding: 0 }}>
                                Save this answer
                              </Button>
                            )}
                            {showManualSyncHelpers && (
                              <>
                                <Button size="small" type="link" icon={<CopyOutlined />} onClick={() => copyValue(item.key)} style={{ padding: 0 }}>
                                  Copy value
                                </Button>
                                {current?.certify_deep_link && (
                                  <Button size="small" type="link" icon={<LinkOutlined />} href={current.certify_deep_link} target="_blank" rel="noreferrer" style={{ padding: 0 }}>
                                    Open on Certify
                                  </Button>
                                )}
                              </>
                            )}
                            {hasValue && syncStatus !== 'approved' && (
                              <Button size="small" type="link" icon={<AuditOutlined />} onClick={() => handleApprove(item.key)} style={{ padding: 0, color: '#52c41a' }}>
                                Approve
                              </Button>
                            )}
                            {hasValue && syncStatus !== 'rejected' && (
                              <Button
                                size="small" type="link" icon={<CloseCircleOutlined />}
                                onClick={() => setRejectModal({ open: true, key: item.key, label: item.label, note: current?.reviewer_note || '' })}
                                style={{ padding: 0, color: '#cf1322' }}
                              >
                                Request changes
                              </Button>
                            )}
                            {current?.answered_by && (
                              <Text type="secondary" style={{ fontSize: 12 }}>
                                answered by {current.answered_by}
                              </Text>
                            )}
                            {current?.reviewer_email && current?.reviewer_status === 'approved' && (
                              <Text type="secondary" style={{ fontSize: 12 }}>
                                · approved by {current.reviewer_email}
                              </Text>
                            )}
                          </Space>
                        </Form.Item>
                      </Col>
                    );
                  })}
                </Row>
              </Form>
            ),
          };
        })}
      />

      <Modal
        title={<Space><CloseCircleOutlined style={{ color: '#cf1322' }} /> Request changes — {rejectModal.label}</Space>}
        open={rejectModal.open}
        onOk={handleRequestChanges}
        onCancel={() => setRejectModal({ open: false })}
        okText="Request changes"
        okButtonProps={{ danger: true }}
      >
        <Paragraph type="secondary" style={{ marginTop: 0 }}>
          This marks the answer as rejected, records the reviewer note against the audit trail, and opens a
          matching entry in the Issues Inbox so the project team can address it.
        </Paragraph>
        <TextArea
          rows={4}
          placeholder="What needs to change or what is missing?"
          value={rejectModal.note}
          onChange={e => setRejectModal(prev => ({ ...prev, note: e.target.value }))}
        />
      </Modal>
    </Card>
  );
};

export default ProjectDesignQuestionnaire;
