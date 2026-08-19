"use client";

import React, { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Input,
  Result,
  Select,
  Space,
  Spin,
  Steps,
  Typography,
  message,
} from "antd";
import {
  createLedgerRetirement,
  getLedgerBalance,
  getLedgerBeneficiaries,
} from "@/app/services/api/ledgerAPI";
import type {
  IsometricBeneficiary,
  IsometricRetirementPurpose,
} from "@/app/services/api/isometricTypes";
import BatchSelector from "./components/BatchSelector";
import CertificateLink from "./components/CertificateLink";
import TransactionConfirmModal from "./components/TransactionConfirmModal";
import { useActiveBatches } from "./hooks/useActiveBatches";
import styles from "./ledger.module.css";
import type { BatchSelection } from "./types/batchSelection";
import { selectionsToPayload, totalSelectionKg } from "./types/batchSelection";
import { REGISTRY_LABELS, type LedgerRegistry } from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";
import { extractPaginatedNodes } from "./utils/extractPaginatedNodes";
import { unwrapLedgerEnvelope } from "./utils/unwrapLedgerEnvelope";

const { Text, Title } = Typography;
const { TextArea } = Input;

const PURPOSE_OPTIONS: { value: IsometricRetirementPurpose; label: string }[] = [
  { value: "corporate_targets", label: "Corporate targets" },
  { value: "product_and_services", label: "Product and services" },
  { value: "events", label: "Events" },
  { value: "business_operations", label: "Business operations" },
  { value: "other", label: "Other" },
];

interface RetireCreditsWizardProps {
  activeRegistry: LedgerRegistry;
}

export default function RetireCreditsWizard({ activeRegistry }: RetireCreditsWizardProps) {
  const registry = activeRegistry === "all" ? LEDGER_ACTIVE_REGISTRY : activeRegistry;
  const [step, setStep] = useState(0);
  const [beneficiaries, setBeneficiaries] = useState<IsometricBeneficiary[]>([]);
  const [selfOrg, setSelfOrg] = useState<{ id: string; name: string } | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [purposes, setPurposes] = useState<IsometricRetirementPurpose[]>([]);
  const [beneficiaryId, setBeneficiaryId] = useState<string | undefined>();
  const [notes, setNotes] = useState("");
  const [selections, setSelections] = useState<BatchSelection[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ id: string; url?: string } | null>(null);

  const { batches, loading: batchesLoading, error: batchesError, refresh: refreshBatches } =
    useActiveBatches(registry);

  const loadMeta = async () => {
    setMetaLoading(true);
    setMetaError(null);
    try {
      const [benefRes, balanceRes] = await Promise.all([
        getLedgerBeneficiaries(registry, { first: "100" }),
        getLedgerBalance(registry),
      ]);

      if (!benefRes?.success) {
        throw new Error(
          (benefRes as { message?: string })?.message || "Failed to load beneficiaries",
        );
      }

      const { nodes } = extractPaginatedNodes<IsometricBeneficiary>(benefRes.data);
      setBeneficiaries(nodes);

      const org = (balanceRes.data as { organisation?: { id?: string; name?: string } })
        ?.organisation;
      if (org?.id) {
        setSelfOrg({ id: org.id, name: org.name || "Your organisation" });
        setBeneficiaryId((current) => current ?? org.id);
      }
    } catch (err) {
      setBeneficiaries([]);
      setSelfOrg(null);
      setMetaError(err instanceof Error ? err.message : "Failed to load retirement options");
    } finally {
      setMetaLoading(false);
    }
  };

  React.useEffect(() => {
    loadMeta();
    refreshBatches();
  }, [registry]); // eslint-disable-line react-hooks/exhaustive-deps

  const beneficiaryOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [];
    if (selfOrg) {
      options.push({ value: selfOrg.id, label: `${selfOrg.name} (self)` });
    }
    for (const b of beneficiaries) {
      if (b.id !== selfOrg?.id) {
        options.push({ value: b.id, label: b.name });
      }
    }
    return options;
  }, [beneficiaries, selfOrg]);

  const beneficiaryLabel =
    beneficiaryOptions.find((o) => o.value === beneficiaryId)?.label || beneficiaryId;

  const totalKg = totalSelectionKg(selections);
  const canProceedStep0 = purposes.length > 0 && !!beneficiaryId;
  const canProceedStep1 = selections.length > 0 && totalKg > 0;

  const handleSubmit = async () => {
    if (!beneficiaryId || purposes.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const res = await createLedgerRetirement(registry, {
        beneficiary_organisation_id: beneficiaryId,
        retirement_purposes: purposes,
        notes: notes.trim() || undefined,
        credit_batch_quantities: selectionsToPayload(selections),
      });
      if (!res?.success) {
        throw new Error((res as { message?: string })?.message || "Retirement failed");
      }
      const result = unwrapLedgerEnvelope<{ id?: string; url?: string }>(res.data);
      setSuccess({ id: result?.id || "retirement", url: result?.url });
      setConfirmOpen(false);
      message.success("Credits retired successfully");
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Retirement failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <Result
        status="success"
        title="Retirement complete"
        subTitle={`Retirement ${success.id} was recorded on ${REGISTRY_LABELS[registry]}.`}
        extra={
          <Space>
            <CertificateLink url={success.url} />
            <Button
              onClick={() => {
                setSuccess(null);
                setStep(0);
                setSelections([]);
                setPurposes([]);
                loadMeta();
                refreshBatches();
              }}
            >
              Retire more
            </Button>
          </Space>
        }
      />
    );
  }

  return (
    <div className={styles.wizardPanel}>
      <Title level={4} className={styles.overviewTitle}>Retire credits</Title>
      <Steps
        current={step}
        className={styles.wizardSteps}
        items={[
          { title: "Purpose & beneficiary" },
          { title: "Select batches" },
          { title: "Confirm" },
        ]}
      />

      {step === 0 && (
        <div className={styles.wizardStepBody}>
          {metaLoading ? (
            <div className={styles.overviewLoading}>
              <Spin />
              <Text type="secondary">Loading options…</Text>
            </div>
          ) : metaError ? (
            <Alert
              type="error"
              showIcon
              message={metaError}
              action={<Button size="small" onClick={loadMeta}>Retry</Button>}
            />
          ) : (
            <>
              <div className={styles.formField}>
                <Text strong>Retirement purposes</Text>
                <Checkbox.Group
                  options={PURPOSE_OPTIONS}
                  value={purposes}
                  onChange={(values) => setPurposes(values as IsometricRetirementPurpose[])}
                  className={styles.purposeGroup}
                />
              </div>
              <div className={styles.formField}>
                <Text strong>Beneficiary</Text>
                {beneficiaryOptions.length === 0 ? (
                  <Empty description="No beneficiaries available" />
                ) : (
                  <Select
                    showSearch
                    placeholder="Select beneficiary"
                    optionFilterProp="label"
                    value={beneficiaryId}
                    onChange={setBeneficiaryId}
                    options={beneficiaryOptions}
                    style={{ width: "100%" }}
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}

      {step === 1 && (
        <div className={styles.wizardStepBody}>
          <BatchSelector
            registry={registry}
            batches={batches}
            selections={selections}
            loading={batchesLoading}
            error={batchesError}
            onRefresh={refreshBatches}
            onChange={setSelections}
          />
        </div>
      )}

      {step === 2 && (
        <div className={styles.wizardStepBody}>
          <Alert
            type="error"
            showIcon
            message="Retirement is permanent and cannot be undone."
          />
          <dl className={styles.confirmList}>
            <div className={styles.confirmRow}>
              <Text type="secondary">Beneficiary</Text>
              <Text strong>{beneficiaryLabel || "—"}</Text>
            </div>
            <div className={styles.confirmRow}>
              <Text type="secondary">Purposes</Text>
              <Text strong>{purposes.map((p) => PURPOSE_OPTIONS.find((o) => o.value === p)?.label || p).join(", ")}</Text>
            </div>
            <div className={styles.confirmRow}>
              <Text type="secondary">Batches</Text>
              <Text strong>{selections.length}</Text>
            </div>
          </dl>
          <div className={styles.formField}>
            <Text strong>Notes (optional)</Text>
            <TextArea
              rows={3}
              maxLength={256}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Retirement notes"
            />
          </div>
        </div>
      )}

      <div className={styles.wizardFooter}>
        <Button disabled={step === 0 || submitting} onClick={() => setStep((s) => s - 1)}>
          Back
        </Button>
        {step < 2 ? (
          <Button
            type="primary"
            disabled={(step === 0 && !canProceedStep0) || (step === 1 && !canProceedStep1)}
            onClick={() => setStep((s) => s + 1)}
          >
            Next
          </Button>
        ) : (
          <Button
            type="primary"
            disabled={!canProceedStep1 || submitting}
            onClick={() => setConfirmOpen(true)}
          >
            Review & submit
          </Button>
        )}
      </div>

      <TransactionConfirmModal
        open={confirmOpen}
        title="Confirm retirement"
        totalKg={totalKg}
        danger
        warning="Retirement is permanent and cannot be undone."
        rows={[
          { label: "Beneficiary", value: beneficiaryLabel || "—" },
          {
            label: "Purposes",
            value: purposes
              .map((p) => PURPOSE_OPTIONS.find((o) => o.value === p)?.label || p)
              .join(", "),
          },
          { label: "Notes", value: notes.trim() || "—" },
        ]}
        loading={submitting}
        onConfirm={handleSubmit}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
