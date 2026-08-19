"use client";

/**
 * CreateProjectWizard
 *
 * Mirrors Isometric Certify's "Create new project" 4-step wizard
 * (Details → Protocol → Modules → Summary). Renders entirely from the
 * static catalog (`GET /api/parity/protocol-catalog`) so the visible
 * options stay in lock-step with what Certify offers.
 *
 * On submit it calls `POST /api/parity/projects/create-with-certify`,
 * which persists the new MinRV project in `pending_link` state and returns
 * a deep-link + clipboard payload. The user finishes creation on Certify;
 * `<CertifyHandoffModal>` (defined below) then polls the auto-link
 * endpoint until the records are bridged.
 *
 * Why a separate component? `ProjectForm.tsx` is already 2k+ lines; adding
 * a fourth step to its existing 3-step Steps UI would be unmaintainable.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Input, Select, Button, message, Tooltip } from "antd";
import {
  ArrowRightOutlined,
  ArrowLeftOutlined,
  GlobalOutlined,
  ExperimentOutlined,
  CloudUploadOutlined,
  RocketOutlined,
  CheckOutlined,
  LinkOutlined,
  CopyOutlined,
  ExportOutlined,
  CloseOutlined,
} from "@ant-design/icons";
import styles from "./CreateProjectWizard.module.css";
import {
  getProtocolCatalog,
  createProjectWithCertify,
  type ProtocolCatalog,
  type CatalogProtocol,
  type CatalogModule,
} from "@/app/services/api/parityAPI";
import { attemptAutoLink, manualLinkCertify } from "@/app/services/api/isometricAPI";

const { TextArea } = Input;

interface CreateProjectWizardProps {
  open: boolean;
  tenantId: string;
  isSandbox?: boolean;
  onClose: () => void;
  /** Fired after the local project is created but before the handoff modal
   *  closes. Lets the parent refresh its project list optimistically. */
  onCreated?: (localProjectId: string) => void;
  /** Fired once the auto-link / manual-link succeeds. Lets the parent
   *  flip the card badge. */
  onLinked?: (localProjectId: string, isometricProjectId: string) => void;
}

interface WizardDraft {
  name: string;
  description: string;
  countryCode: string | undefined;
  pathway: string | undefined;
  protocolSlug: string | undefined;
  selectedModuleKeys: string[];
}

const STEPS = [
  { id: 0, label: "Project details", eyebrow: "Step 1 of 4", title: "Project details", subtitle: "Tell us about your project." },
  { id: 1, label: "Choose protocol", eyebrow: "Step 2 of 4", title: "Choose a protocol", subtitle: "Select the carbon removal protocol that fits your project." },
  { id: 2, label: "Choose modules", eyebrow: "Step 3 of 4", title: "Select modules", subtitle: "Required modules are pre-selected. Add optional modules as needed." },
  { id: 3, label: "Review", eyebrow: "Step 4 of 4", title: "Review & create", subtitle: "Confirm the details below — they will be sent to Isometric Certify." },
];

const PathwayIcon: React.FC<{ kind?: string }> = ({ kind }) => {
  // Lightweight monogram — Isometric uses bespoke icons we can't ship.
  const map: Record<string, string> = {
    biomass: "B",
    dac: "D",
    ew: "E",
    mineral: "M",
    biosphere: "🌿",
    marine: "M",
    spp: "S",
  };
  return <span style={{ fontWeight: 700, fontSize: 13 }}>{map[kind || ""] || "•"}</span>;
};

const CreateProjectWizard: React.FC<CreateProjectWizardProps> = ({
  open,
  tenantId,
  isSandbox = true,
  onClose,
  onCreated,
  onLinked,
}) => {
  const [step, setStep] = useState(0);
  const [catalog, setCatalog] = useState<ProtocolCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [draft, setDraft] = useState<WizardDraft>({
    name: "",
    description: "",
    countryCode: undefined,
    pathway: undefined,
    protocolSlug: undefined,
    selectedModuleKeys: [],
  });
  const [submitting, setSubmitting] = useState(false);

  // Handoff state ----------------------------------------------------------
  const [handoff, setHandoff] = useState<{
    open: boolean;
    localProjectId: string | null;
    deepLink: string | null;
    clipboardPayload: string | null;
    autoCreating: boolean;
  }>({ open: false, localProjectId: null, deepLink: null, clipboardPayload: null, autoCreating: false });

  // Reset state whenever the modal re-opens.
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setSubmitting(false);
    setDraft({
      name: "",
      description: "",
      countryCode: undefined,
      pathway: undefined,
      protocolSlug: undefined,
      selectedModuleKeys: [],
    });
  }, [open]);

  // Fetch the catalog once on mount; cached for the session.
  useEffect(() => {
    if (!open || catalog || catalogLoading) return;
    setCatalogLoading(true);
    getProtocolCatalog()
      .then((res) => {
        if (res?.success && res.data) setCatalog(res.data);
      })
      .catch((err) => {
        console.error("Failed to load protocol catalog:", err);
        message.error("Failed to load Isometric catalog");
      })
      .finally(() => setCatalogLoading(false));
  }, [open, catalog, catalogLoading]);

  // Pre-select required modules whenever the user picks a protocol.
  useEffect(() => {
    if (!catalog || !draft.protocolSlug) return;
    const proto = catalog.protocols.find((p) => p.slug === draft.protocolSlug);
    if (!proto) return;
    const required = proto.modules.filter((m) => m.required).map((m) => m.key);
    setDraft((d) => ({
      ...d,
      selectedModuleKeys: Array.from(new Set([...required, ...d.selectedModuleKeys])),
    }));
  }, [catalog, draft.protocolSlug]);

  // Derived data -----------------------------------------------------------
  const pathwayDef = useMemo(
    () => catalog?.pathways.find((p) => p.key === draft.pathway) || null,
    [catalog, draft.pathway]
  );
  const protocolsForPathway = useMemo(
    () => (catalog?.protocols || []).filter((p) => p.pathway === draft.pathway),
    [catalog, draft.pathway]
  );
  const protocolDef = useMemo<CatalogProtocol | null>(
    () => catalog?.protocols.find((p) => p.slug === draft.protocolSlug) || null,
    [catalog, draft.protocolSlug]
  );
  const countryDef = useMemo(
    () => catalog?.countries.find((c) => c.code === draft.countryCode) || null,
    [catalog, draft.countryCode]
  );

  const groupedModules = useMemo(() => {
    if (!protocolDef) return [];
    const groups: Record<string, CatalogModule[]> = {};
    for (const m of protocolDef.modules) {
      (groups[m.group] = groups[m.group] || []).push(m);
    }
    return Object.entries(groups);
  }, [protocolDef]);

  const selectedModules = useMemo(
    () =>
      protocolDef
        ? protocolDef.modules.filter((m) => draft.selectedModuleKeys.includes(m.key))
        : [],
    [protocolDef, draft.selectedModuleKeys]
  );

  // Step gating ------------------------------------------------------------
  const canContinue = useMemo(() => {
    if (step === 0) return !!draft.name.trim() && !!draft.countryCode && !!draft.pathway;
    if (step === 1) return !!draft.protocolSlug;
    if (step === 2) return selectedModules.length > 0;
    return true;
  }, [step, draft, selectedModules.length]);

  const dynamicTitle = draft.name.trim()
    ? `New project: ${draft.name.trim()}`
    : "Create new project";

  // Submit -----------------------------------------------------------------
  const handleSubmit = async () => {
    if (!protocolDef) return;
    setSubmitting(true);
    try {
      const res = await createProjectWithCertify({
        tenant_id: tenantId,
        name: draft.name.trim(),
        description: draft.description?.trim() || undefined,
        country_code: draft.countryCode,
        pathway: draft.pathway,
        protocol_slug: protocolDef.slug,
        protocol_version: protocolDef.version,
        protocol_name: protocolDef.name,
        selected_modules: selectedModules.map((m) => ({
          key: m.key,
          name: m.name,
          version: m.version,
          group: m.group,
          required: m.required,
        })),
        is_sandbox: isSandbox,
      });
      if (!res?.success) throw new Error(res?.message || "Create failed");

      onCreated?.(res.localProjectId);
      message.success(
        res.certify.autoCreating
          ? "Project saved \u2014 Certify sync is running automatically."
          : "Project saved locally. Finish creation on Isometric Certify."
      );

      // Close the wizard and open the handoff modal.
      onClose();
      setHandoff({
        open: true,
        localProjectId: res.localProjectId,
        deepLink: res.certify.deepLink,
        clipboardPayload: res.certify.clipboardPayload,
        autoCreating: !!res.certify.autoCreating,
      });
    } catch (err: any) {
      console.error("create-with-certify failed", err);
      message.error(err?.message || "Failed to create project");
    } finally {
      setSubmitting(false);
    }
  };

  // ----------------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------------

  const meta = STEPS[step];

  return (
    <>
      <Modal
        open={open}
        onCancel={() => (submitting ? null : onClose())}
        footer={null}
        closable={false}
        width={1024}
        centered
        destroyOnClose
        className={styles.modalRoot}
        maskClosable={!submitting}
      >
        <div className={styles.shell}>
          {/* ---------- Side rail ---------- */}
          <aside className={styles.rail}>
            <p className={styles.railTitle}>{dynamicTitle}</p>
            {STEPS.map((s) => {
              const cls = [styles.railItem];
              if (s.id === step) cls.push(styles.active);
              else if (s.id < step) cls.push(styles.done, styles.clickable);
              return (
                <div
                  key={s.id}
                  className={cls.join(" ")}
                  onClick={() => {
                    if (s.id < step) setStep(s.id);
                  }}
                >
                  <div className={styles.railCircle}>
                    {s.id < step ? <CheckOutlined style={{ fontSize: 11 }} /> : s.id + 1}
                  </div>
                  <div className={styles.railLabel}>{s.label}</div>
                </div>
              );
            })}
          </aside>

          {/* ---------- Body ---------- */}
          <section className={styles.body}>
            <header className={styles.bodyHeader}>
              <p className={styles.eyebrow}>{meta.eyebrow}</p>
              <h2 className={styles.headerTitle}>{meta.title}</h2>
              <p className={styles.headerSubtitle}>{meta.subtitle}</p>
            </header>

            <div className={styles.bodyContent}>
              {/* ===== Step 0 — Details ===== */}
              {step === 0 && (
                <DetailsStep
                  draft={draft}
                  setDraft={setDraft}
                  catalog={catalog}
                  catalogLoading={catalogLoading}
                />
              )}

              {/* ===== Step 1 — Protocol ===== */}
              {step === 1 && (
                <ProtocolStep
                  draft={draft}
                  setDraft={setDraft}
                  protocols={protocolsForPathway}
                  pathwayLabel={pathwayDef?.label}
                />
              )}

              {/* ===== Step 2 — Modules ===== */}
              {step === 2 && (
                <ModulesStep
                  draft={draft}
                  setDraft={setDraft}
                  groups={groupedModules}
                  protocol={protocolDef}
                />
              )}

              {/* ===== Step 3 — Summary ===== */}
              {step === 3 && (
                <SummaryStep
                  name={draft.name}
                  description={draft.description}
                  pathwayLabel={pathwayDef?.label}
                  protocol={protocolDef}
                  country={countryDef}
                  modules={selectedModules}
                />
              )}
            </div>

            {/* ---------- Footer ---------- */}
            <div className={styles.footer}>
              <div className={styles.footerLeft}>
                <Button
                  className={styles.btnGhost}
                  onClick={onClose}
                  disabled={submitting}
                  icon={<CloseOutlined />}
                >
                  Cancel
                </Button>
              </div>
              <div className={styles.footerRight}>
                {step > 0 && (
                  <Button
                    className={styles.btnGhost}
                    onClick={() => setStep((s) => Math.max(0, s - 1))}
                    icon={<ArrowLeftOutlined />}
                    disabled={submitting}
                  >
                    Back
                  </Button>
                )}
                {step < STEPS.length - 1 ? (
                  <Button
                    className={styles.btnPrimary}
                    onClick={() => setStep((s) => s + 1)}
                    disabled={!canContinue}
                  >
                    Continue <ArrowRightOutlined />
                  </Button>
                ) : (
                  <Button
                    className={styles.btnPrimary}
                    loading={submitting}
                    onClick={handleSubmit}
                    icon={<RocketOutlined />}
                    disabled={!canContinue}
                  >
                    Create project
                  </Button>
                )}
              </div>
            </div>
          </section>
        </div>
      </Modal>

      <CertifyHandoffModal
        open={handoff.open}
        localProjectId={handoff.localProjectId}
        deepLink={handoff.deepLink}
        clipboardPayload={handoff.clipboardPayload}
        autoCreating={handoff.autoCreating}
        onClose={() => setHandoff({ open: false, localProjectId: null, deepLink: null, clipboardPayload: null, autoCreating: false })}
        onLinked={(localId, isoId) => onLinked?.(localId, isoId)}
      />
    </>
  );
};

// =============================================================================
// Step components — kept inside this file so the wizard ships as one unit.
// =============================================================================

interface DetailsStepProps {
  draft: WizardDraft;
  setDraft: React.Dispatch<React.SetStateAction<WizardDraft>>;
  catalog: ProtocolCatalog | null;
  catalogLoading: boolean;
}

const DetailsStep: React.FC<DetailsStepProps> = ({ draft, setDraft, catalog, catalogLoading }) => {
  return (
    <>
      <div className={styles.fieldRow}>
        <label className={styles.fieldLabel}>Project title</label>
        <Input
          className={styles.input}
          placeholder="e.g. Olivine weathering pilot — Site A"
          value={draft.name}
          onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          maxLength={120}
        />
        <span className={styles.fieldHint}>This is shown to verifiers and on Certify.</span>
      </div>

      <div className={styles.fieldRow}>
        <label className={styles.fieldLabel}>Description</label>
        <TextArea
          className={styles.textarea}
          rows={3}
          maxLength={600}
          placeholder="Short summary — feedstock, deployment, expected scale."
          value={draft.description}
          onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
        />
      </div>

      <div className={styles.fieldRow}>
        <label className={styles.fieldLabel}>Country</label>
        <Select
          className={styles.select}
          showSearch
          allowClear
          loading={catalogLoading}
          placeholder="Select a country"
          value={draft.countryCode}
          onChange={(v) => setDraft((d) => ({ ...d, countryCode: v }))}
          optionFilterProp="label"
          options={(catalog?.countries || []).map((c) => ({
            value: c.code,
            label: `${c.name} (${c.code})`,
          }))}
          style={{ width: "100%" }}
          suffixIcon={<GlobalOutlined />}
        />
      </div>

      <div className={styles.fieldRow}>
        <label className={styles.fieldLabel}>Pathway</label>
        <div className={styles.tileGrid}>
          {(catalog?.pathways || []).map((p) => {
            const cls = [styles.tile];
            if (draft.pathway === p.key) cls.push(styles.selected);
            if (p.disabled) cls.push(styles.disabled);
            return (
              <div
                key={p.key}
                className={cls.join(" ")}
                onClick={() => {
                  if (p.disabled) return;
                  setDraft((d) => ({
                    ...d,
                    pathway: p.key,
                    // Reset downstream choices if pathway changes.
                    protocolSlug: d.pathway === p.key ? d.protocolSlug : undefined,
                    selectedModuleKeys: d.pathway === p.key ? d.selectedModuleKeys : [],
                  }));
                }}
              >
                <span className={styles.tileRadio} />
                <span className={styles.tileIcon}>
                  <PathwayIcon kind={p.icon} />
                </span>
                <span className={styles.tileLabel}>{p.label}</span>
                {p.disabled && <span className={styles.tileBadge}>Coming soon</span>}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
};

interface ProtocolStepProps {
  draft: WizardDraft;
  setDraft: React.Dispatch<React.SetStateAction<WizardDraft>>;
  protocols: CatalogProtocol[];
  pathwayLabel?: string;
}

const ProtocolStep: React.FC<ProtocolStepProps> = ({ draft, setDraft, protocols, pathwayLabel }) => {
  if (protocols.length === 0) {
    return (
      <div className={styles.emptyState}>
        <ExperimentOutlined style={{ fontSize: 22, color: "#94a3b8" }} />
        <div style={{ marginTop: 8 }}>
          No protocols available yet for {pathwayLabel || "this pathway"} — open Isometric to browse.
        </div>
      </div>
    );
  }

  return (
    <div className={styles.protocolList}>
      {protocols.map((p) => {
        const isSel = draft.protocolSlug === p.slug;
        return (
          <div
            key={p.slug}
            className={`${styles.protocolRow} ${isSel ? styles.selected : ""}`}
            onClick={() => {
              setDraft((d) => ({
                ...d,
                protocolSlug: p.slug,
                // Reset modules when protocol changes — they'll be pre-selected
                // by the wizard effect.
                selectedModuleKeys: d.protocolSlug === p.slug ? d.selectedModuleKeys : [],
              }));
            }}
          >
            <span className={styles.tileRadio} />
            <div className={styles.protocolMeta}>
              <span className={styles.protocolName}>{p.name}</span>
              <span className={styles.protocolSub}>{p.modules.length} modules included</span>
            </div>
            <span className={styles.versionPill}>{p.version}</span>
          </div>
        );
      })}
    </div>
  );
};

interface ModulesStepProps {
  draft: WizardDraft;
  setDraft: React.Dispatch<React.SetStateAction<WizardDraft>>;
  groups: Array<[string, CatalogModule[]]>;
  protocol: CatalogProtocol | null;
}

const ModulesStep: React.FC<ModulesStepProps> = ({ draft, setDraft, groups, protocol }) => {
  if (!protocol) {
    return <div className={styles.emptyState}>Select a protocol first.</div>;
  }
  const toggle = (m: CatalogModule) => {
    if (m.required) return; // can't unselect required
    setDraft((d) => {
      const next = new Set(d.selectedModuleKeys);
      if (next.has(m.key)) next.delete(m.key);
      else next.add(m.key);
      return { ...d, selectedModuleKeys: Array.from(next) };
    });
  };
  return (
    <>
      {groups.map(([groupName, modules]) => (
        <div key={groupName} className={styles.moduleGroup}>
          <div className={styles.moduleGroupHeader}>{groupName}</div>
          {modules.map((m) => {
            const checked = draft.selectedModuleKeys.includes(m.key);
            return (
              <div
                key={m.key}
                className={styles.moduleRow}
                onClick={() => toggle(m)}
                style={{ cursor: m.required ? "default" : "pointer" }}
              >
                <span className={`${styles.moduleCheckbox} ${checked ? styles.checked : ""}`}>
                  {checked && <CheckOutlined style={{ fontSize: 10 }} />}
                </span>
                <span className={styles.moduleName}>
                  {m.name}
                  {m.required && <span className={styles.moduleRequired}>(Required)</span>}
                </span>
                <span className={styles.moduleVersion}>{m.version}</span>
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
};

interface SummaryStepProps {
  name: string;
  description: string;
  pathwayLabel?: string;
  protocol: CatalogProtocol | null;
  country: { code: string; name: string } | null;
  modules: CatalogModule[];
}

const SummaryStep: React.FC<SummaryStepProps> = ({
  name,
  description,
  pathwayLabel,
  protocol,
  country,
  modules,
}) => {
  return (
    <>
      <div className={styles.summaryCard}>
        <p className={styles.summaryTitle}>Project</p>
        <div className={styles.summaryValue}>{name || "—"}</div>
        {description && (
          <div style={{ marginTop: 8, color: "#475569", fontSize: 13 }}>{description}</div>
        )}
      </div>
      <div className={styles.summaryCard}>
        <p className={styles.summaryTitle}>Location & pathway</p>
        <div className={styles.summaryValue}>
          {country ? `${country.name} (${country.code})` : "—"} · {pathwayLabel || "—"}
        </div>
      </div>
      <div className={styles.summaryCard}>
        <p className={styles.summaryTitle}>Protocol</p>
        <div className={styles.summaryValue}>
          {protocol ? `${protocol.name} (${protocol.version})` : "—"}
        </div>
      </div>
      <div className={styles.summaryCard}>
        <p className={styles.summaryTitle}>Modules ({modules.length})</p>
        <ul className={styles.summaryList}>
          {modules.map((m) => (
            <li key={m.key}>
              {m.name} <span style={{ color: "#94a3b8" }}>({m.version})</span>
              {m.required && <span style={{ color: "#94a3b8" }}> · required</span>}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
};

// =============================================================================
// CertifyHandoffModal
//
// Opens immediately after the local project is created. Gives the user the
// clipboard payload + a deep-link to Certify, and starts polling the
// auto-link endpoint every ~15s for up to 10 minutes. The user can also
// paste a Certify project ID for a manual link.
// =============================================================================

interface CertifyHandoffModalProps {
  open: boolean;
  localProjectId: string | null;
  deepLink: string | null;
  clipboardPayload: string | null;
  /** When true, the backend's headless automator is creating the project on
   *  Certify in the background. The modal hides the manual handoff UI and
   *  shows an auto-syncing state, polling auto-link to flip to Linked. */
  autoCreating?: boolean;
  onClose: () => void;
  onLinked?: (localProjectId: string, isometricProjectId: string) => void;
}

const CertifyHandoffModal: React.FC<CertifyHandoffModalProps> = ({
  open,
  localProjectId,
  deepLink,
  clipboardPayload,
  autoCreating = false,
  onClose,
  onLinked,
}) => {
  const [polling, setPolling] = useState(false);
  const [linked, setLinked] = useState<{ id: string; name?: string } | null>(null);
  const [manualId, setManualId] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollStartedAt = useRef<number>(0);

  useEffect(() => {
    if (!open) {
      setLinked(null);
      setPolling(false);
      setManualId("");
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      return;
    }
    // When the backend automator is running, kick off polling immediately
    // so the modal flips to "Linked" the instant Puppeteer finishes — no
    // user click required.
    if (autoCreating && localProjectId) startPolling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoCreating, localProjectId]);

  const stopPoll = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    setPolling(false);
  };

  const startPolling = () => {
    if (!localProjectId) return;
    if (pollRef.current) return;
    setPolling(true);
    pollStartedAt.current = Date.now();
    const tick = async () => {
      if (!localProjectId) return;
      try {
        const res = await attemptAutoLink(localProjectId);
        if (res?.linked && res.isometricProjectId) {
          setLinked({ id: res.isometricProjectId, name: res.isometricProjectName });
          stopPoll();
          onLinked?.(localProjectId, res.isometricProjectId);
          message.success(`Linked to Certify project ${res.isometricProjectId}`);
        }
      } catch (err) {
        console.warn("auto-link tick failed:", err);
      }
      // Stop after 10 minutes regardless.
      if (Date.now() - pollStartedAt.current > 10 * 60 * 1000) {
        stopPoll();
      }
    };
    // Try once immediately, then every 15s.
    void tick();
    pollRef.current = setInterval(tick, 15_000);
  };

  const handleCopy = async () => {
    if (!clipboardPayload) return;
    try {
      await navigator.clipboard.writeText(clipboardPayload);
      message.success("Project details copied to clipboard");
    } catch {
      message.error("Could not copy — please select and copy manually");
    }
  };

  const handleOpenCertify = () => {
    if (!deepLink) return;
    window.open(deepLink, "_blank", "noopener,noreferrer");
    startPolling();
  };

  const handleManualLink = async () => {
    if (!localProjectId || !manualId.trim()) return;
    setManualBusy(true);
    try {
      const res = await manualLinkCertify(localProjectId, manualId.trim());
      if (res?.linked && res.isometricProjectId) {
        setLinked({ id: res.isometricProjectId, name: res.isometricProjectName });
        stopPoll();
        onLinked?.(localProjectId, res.isometricProjectId);
        message.success(`Linked to ${res.isometricProjectId}`);
      } else {
        message.error("Manual link failed — check the Certify project ID.");
      }
    } catch (err: any) {
      console.error(err);
      message.error(err?.message || "Manual link failed");
    } finally {
      setManualBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={() => (manualBusy ? null : onClose())}
      footer={null}
      closable={false}
      width={620}
      centered
      destroyOnClose
      className={styles.modalRoot}
    >
      <div className={styles.handoffShell}>
        <div>
          <p className={styles.handoffEyebrow}>
            {autoCreating ? "Syncing to Isometric Certify" : "Step 4 of 4 — finish on Certify"}
          </p>
          <h3 className={styles.handoffTitle}>
            {linked
              ? "Linked to Isometric Certify"
              : autoCreating
                ? "Creating your project on Certify…"
                : "Open Isometric Certify to finalize"}
          </h3>
        </div>

        {linked ? (
          <div className={styles.handoffBody}>
            <CheckOutlined style={{ color: "#16a34a", marginRight: 6 }} />
            Your MinRV project is now linked to Certify project{" "}
            <code style={{ background: "#f1f5f9", padding: "2px 6px", borderRadius: 4 }}>
              {linked.id}
            </code>
            {linked.name && <> ({linked.name})</>}. The rest of the pipeline will sync automatically.
          </div>
        ) : autoCreating ? (
          <>
            <div className={styles.handoffBody}>
              MinRV is creating this project on Isometric Certify in the
              background. This usually takes 15–30 seconds. The card will
              flip to <strong>Linked</strong> as soon as it&apos;s done — you
              can safely close this dialog and keep working.
            </div>
            <div className={styles.handoffActions}>
              <span className={styles.handoffStatus}>
                <span className={styles.spinner} />
                Watching Certify for the new project…
              </span>
            </div>
            <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 14 }}>
              <label className={styles.fieldLabel} style={{ marginBottom: 6 }}>
                Auto-sync stuck? Paste the Certify project ID to link manually
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <Input
                  className={styles.input}
                  placeholder="prj_..."
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  onPressEnter={handleManualLink}
                  disabled={manualBusy}
                />
                <Button
                  className={styles.btnPrimary}
                  icon={<LinkOutlined />}
                  onClick={handleManualLink}
                  loading={manualBusy}
                  disabled={!manualId.trim()}
                >
                  Link
                </Button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className={styles.handoffBody}>
              MinRV captured your project locally, but Isometric&apos;s public API
              doesn&apos;t expose project create today. Paste the details into
              Certify, click <em>Create project</em> there, then come back —
              we&apos;ll auto-link the records.
            </div>

            <div className={styles.handoffPayload}>
              <TextArea rows={6} value={clipboardPayload || ""} readOnly />
            </div>

            <div className={styles.handoffActions}>
              <span className={styles.handoffStatus}>
                {polling && (
                  <>
                    <span className={styles.spinner} />
                    Watching Certify for the new project…
                  </>
                )}
              </span>
              <Button
                className={styles.btnGhost}
                icon={<CopyOutlined />}
                onClick={handleCopy}
              >
                Copy details
              </Button>
              <Button
                className={styles.btnPrimary}
                icon={<ExportOutlined />}
                onClick={handleOpenCertify}
                disabled={!deepLink}
              >
                Open Isometric Certify
              </Button>
            </div>

            <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 14 }}>
              <label className={styles.fieldLabel} style={{ marginBottom: 6 }}>
                Already created on Certify? Paste the project ID
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <Input
                  className={styles.input}
                  placeholder="prj_..."
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  onPressEnter={handleManualLink}
                  disabled={manualBusy}
                />
                <Tooltip title="Validates the ID with Certify and links the records.">
                  <Button
                    className={styles.btnPrimary}
                    icon={<LinkOutlined />}
                    onClick={handleManualLink}
                    loading={manualBusy}
                    disabled={!manualId.trim()}
                  >
                    Link
                  </Button>
                </Tooltip>
              </div>
            </div>
          </>
        )}

        <div className={styles.handoffActions}>
          <Button className={styles.btnGhost} onClick={onClose} disabled={manualBusy}>
            {linked ? "Done" : "Close — I'll finish later"}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default CreateProjectWizard;
export { CertifyHandoffModal };
