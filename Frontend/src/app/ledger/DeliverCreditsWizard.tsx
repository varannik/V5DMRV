"use client";

import React, { useMemo, useState } from "react";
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
import { createLedgerDelivery, getLedgerOrders } from "@/app/services/api/ledgerAPI";
import type { IsometricOrder } from "@/app/services/api/isometricTypes";
import { parseCreditQuantity } from "@/app/utils/creditUnits";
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

interface DeliverCreditsWizardProps {
  activeRegistry: LedgerRegistry;
}

function isOpenOrder(order: IsometricOrder): boolean {
  const status = String(order.status || "").toUpperCase();
  return status === "PLACED" || status === "IN_PROGRESS";
}

export default function DeliverCreditsWizard({ activeRegistry }: DeliverCreditsWizardProps) {
  const registry = activeRegistry === "all" ? LEDGER_ACTIVE_REGISTRY : activeRegistry;
  const [step, setStep] = useState(0);
  const [orders, setOrders] = useState<IsometricOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | undefined>();
  const [notes, setNotes] = useState("");
  const [selections, setSelections] = useState<BatchSelection[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ id: string; url?: string } | null>(null);

  const { batches, loading: batchesLoading, error: batchesError, refresh: refreshBatches } =
    useActiveBatches(registry);

  const loadOrders = async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const res = await getLedgerOrders(registry, { first: "50" });
      if (!res?.success) {
        throw new Error((res as { message?: string })?.message || "Failed to load orders");
      }
      const { nodes } = extractPaginatedNodes<IsometricOrder>(res.data);
      setOrders(nodes.filter(isOpenOrder));
    } catch (err) {
      setOrders([]);
      setOrdersError(err instanceof Error ? err.message : "Failed to load orders");
    } finally {
      setOrdersLoading(false);
    }
  };

  React.useEffect(() => {
    loadOrders();
    refreshBatches();
  }, [registry]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === orderId),
    [orderId, orders],
  );

  const orderRemainingKg = useMemo(() => {
    if (!selectedOrder) return undefined;
    const ordered = parseCreditQuantity(selectedOrder.credits_ordered || {});
    const delivered = parseCreditQuantity(selectedOrder.credits_delivered || {});
    return Math.max(0, ordered - delivered);
  }, [selectedOrder]);

  const totalKg = totalSelectionKg(selections);
  const canProceedStep0 = !!orderId;
  const canProceedStep1 =
    selections.length > 0 &&
    totalKg > 0 &&
    (orderRemainingKg == null || totalKg <= orderRemainingKg);

  const handleSubmit = async () => {
    if (!orderId || submitting) return;
    setSubmitting(true);
    try {
      const res = await createLedgerDelivery(registry, {
        order_id: orderId,
        notes: notes.trim() || undefined,
        credit_batch_quantities: selectionsToPayload(selections),
      });
      if (!res?.success) {
        throw new Error((res as { message?: string })?.message || "Delivery failed");
      }
      const result = unwrapLedgerEnvelope<{ id?: string; url?: string }>(res.data);
      setSuccess({ id: result?.id || "delivery", url: result?.url });
      setConfirmOpen(false);
      message.success("Credits delivered successfully");
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Delivery failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <Result
        status="success"
        title="Delivery complete"
        subTitle={`Delivery ${success.id} was created on ${REGISTRY_LABELS[registry]}.`}
        extra={
          <Space>
            <CertificateLink url={success.url} />
            <Button onClick={() => { setSuccess(null); setStep(0); setSelections([]); setOrderId(undefined); loadOrders(); refreshBatches(); }}>
              Deliver more
            </Button>
          </Space>
        }
      />
    );
  }

  return (
    <div className={styles.wizardPanel}>
      <Title level={4} className={styles.overviewTitle}>Deliver credits</Title>
      <Steps
        current={step}
        className={styles.wizardSteps}
        items={[
          { title: "Select order" },
          { title: "Select batches" },
          { title: "Confirm" },
        ]}
      />

      {step === 0 && (
        <div className={styles.wizardStepBody}>
          {ordersLoading ? (
            <div className={styles.overviewLoading}><Spin /><Text type="secondary">Loading orders…</Text></div>
          ) : ordersError ? (
            <Alert type="error" showIcon message={ordersError} action={<Button size="small" onClick={loadOrders}>Retry</Button>} />
          ) : orders.length === 0 ? (
            <Empty description="No open orders available for delivery" />
          ) : (
            <div className={styles.formField}>
              <Text strong>Order</Text>
              <Select
                showSearch
                placeholder="Select an open order"
                optionFilterProp="label"
                value={orderId}
                onChange={setOrderId}
                options={orders.map((o) => ({
                  value: o.id,
                  label: `${o.id} · ${o.buyer_organisation?.name || "Buyer"} · ${parseCreditQuantity(o.credits_ordered || {})} kg ordered`,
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
            maxTotalKg={orderRemainingKg}
          />
        </div>
      )}

      {step === 2 && (
        <div className={styles.wizardStepBody}>
          <Alert type="info" showIcon message="Review your delivery details, then confirm to submit." />
          <dl className={styles.confirmList}>
            <div className={styles.confirmRow}>
              <Text type="secondary">Order</Text>
              <Text strong>{orderId}</Text>
            </div>
            <div className={styles.confirmRow}>
              <Text type="secondary">Batches</Text>
              <Text strong>{selections.length}</Text>
            </div>
            <div className={styles.confirmRow}>
              <Text type="secondary">Total</Text>
              <Text strong>{totalKg.toLocaleString()} kg</Text>
            </div>
          </dl>
          <div className={styles.formField}>
            <Text strong>Notes (optional)</Text>
            <TextArea rows={3} maxLength={256} value={notes} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNotes(e.target.value)} placeholder="Delivery notes" />
          </div>
        </div>
      )}

      <div className={styles.wizardFooter}>
        <Button disabled={step === 0 || submitting} onClick={() => setStep((s) => s - 1)}>Back</Button>
        {step < 2 ? (
          <Button
            type="primary"
            disabled={(step === 0 && !canProceedStep0) || (step === 1 && !canProceedStep1)}
            onClick={() => setStep((s) => s + 1)}
          >
            Next
          </Button>
        ) : (
          <Button type="primary" disabled={!canProceedStep1 || submitting} onClick={() => setConfirmOpen(true)}>
            Review & submit
          </Button>
        )}
      </div>

      <TransactionConfirmModal
        open={confirmOpen}
        title="Confirm delivery"
        totalKg={totalKg}
        rows={[
          { label: "Order", value: orderId || "—" },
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
