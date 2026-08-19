"use client";

import React, { useState } from "react";
import {
  Alert,
  Button,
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
import { createLedgerTransfer, getLedgerTransferees } from "@/app/services/api/ledgerAPI";
import type { IsometricTransferee } from "@/app/services/api/isometricTypes";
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

interface TransferCreditsWizardProps {
  activeRegistry: LedgerRegistry;
}

export default function TransferCreditsWizard({ activeRegistry }: TransferCreditsWizardProps) {
  const registry = activeRegistry === "all" ? LEDGER_ACTIVE_REGISTRY : activeRegistry;
  const [step, setStep] = useState(0);
  const [transferees, setTransferees] = useState<IsometricTransferee[]>([]);
  const [transfereesLoading, setTransfereesLoading] = useState(true);
  const [transfereesError, setTransfereesError] = useState<string | null>(null);
  const [recipientId, setRecipientId] = useState<string | undefined>();
  const [notes, setNotes] = useState("");
  const [selections, setSelections] = useState<BatchSelection[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ id: string; url?: string } | null>(null);

  const { batches, loading: batchesLoading, error: batchesError, refresh: refreshBatches } =
    useActiveBatches(registry);

  const loadTransferees = async () => {
    setTransfereesLoading(true);
    setTransfereesError(null);
    try {
      const res = await getLedgerTransferees(registry, { first: "100" });
      if (!res?.success) {
        throw new Error((res as { message?: string })?.message || "Failed to load transferees");
      }
      const { nodes } = extractPaginatedNodes<IsometricTransferee>(res.data);
      setTransferees(nodes);
    } catch (err) {
      setTransferees([]);
      setTransfereesError(err instanceof Error ? err.message : "Failed to load transferees");
    } finally {
      setTransfereesLoading(false);
    }
  };

  React.useEffect(() => {
    loadTransferees();
    refreshBatches();
  }, [registry]); // eslint-disable-line react-hooks/exhaustive-deps

  const recipient = transferees.find((t) => t.id === recipientId);
  const totalKg = totalSelectionKg(selections);
  const canProceedStep0 = !!recipientId;
  const canProceedStep1 = selections.length > 0 && totalKg > 0;

  const handleSubmit = async () => {
    if (!recipientId || submitting) return;
    setSubmitting(true);
    try {
      const res = await createLedgerTransfer(registry, {
        to_organisation_id: recipientId,
        notes: notes.trim() || undefined,
        credit_batch_quantities: selectionsToPayload(selections),
      });
      if (!res?.success) {
        throw new Error((res as { message?: string })?.message || "Transfer failed");
      }
      const result = unwrapLedgerEnvelope<{ id?: string; url?: string }>(res.data);
      setSuccess({ id: result?.id || "transfer", url: result?.url });
      setConfirmOpen(false);
      message.success("Credits transferred successfully");
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Transfer failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <Result
        status="success"
        title="Transfer complete"
        subTitle={`Transfer ${success.id} was created on ${REGISTRY_LABELS[registry]}.`}
        extra={
          <Space>
            <CertificateLink url={success.url} />
            <Button
              onClick={() => {
                setSuccess(null);
                setStep(0);
                setSelections([]);
                setRecipientId(undefined);
                loadTransferees();
                refreshBatches();
              }}
            >
              Transfer more
            </Button>
          </Space>
        }
      />
    );
  }

  return (
    <div className={styles.wizardPanel}>
      <Title level={4} className={styles.overviewTitle}>Transfer credits</Title>
      <Steps
        current={step}
        className={styles.wizardSteps}
        items={[
          { title: "Select recipient" },
          { title: "Select batches" },
          { title: "Confirm" },
        ]}
      />

      {step === 0 && (
        <div className={styles.wizardStepBody}>
          {transfereesLoading ? (
            <div className={styles.overviewLoading}>
              <Spin />
              <Text type="secondary">Loading transferees…</Text>
            </div>
          ) : transfereesError ? (
            <Alert
              type="error"
              showIcon
              message={transfereesError}
              action={<Button size="small" onClick={loadTransferees}>Retry</Button>}
            />
          ) : transferees.length === 0 ? (
            <Empty description="No transferees available" />
          ) : (
            <div className={styles.formField}>
              <Text strong>Recipient organisation</Text>
              <Select
                showSearch
                placeholder="Search transferees"
                optionFilterProp="label"
                value={recipientId}
                onChange={setRecipientId}
                options={transferees.map((t) => ({
                  value: t.id,
                  label: `${t.name}${t.domain ? ` (${t.domain})` : ""}`,
                }))}
                style={{ width: "100%" }}
              />
            </div>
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
            type="warning"
            showIcon
            message="Transfers are irreversible once submitted."
          />
          <dl className={styles.confirmList}>
            <div className={styles.confirmRow}>
              <Text type="secondary">Recipient</Text>
              <Text strong>{recipient?.name || recipientId}</Text>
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
              placeholder="Transfer notes"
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
        title="Confirm transfer"
        totalKg={totalKg}
        warning="This action is irreversible."
        rows={[
          { label: "Recipient", value: recipient?.name || recipientId || "—" },
          { label: "Batches", value: selections.length },
          { label: "Notes", value: notes.trim() || "—" },
        ]}
        loading={submitting}
        onConfirm={handleSubmit}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
