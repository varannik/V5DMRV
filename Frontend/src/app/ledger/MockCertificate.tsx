"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Spin, Typography } from "antd";
import { FileProtectOutlined } from "@ant-design/icons";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getLedgerDelivery,
  getLedgerRetirement,
  getLedgerTransfer,
} from "@/app/services/api/ledgerAPI";
import { parseCreditQuantity, formatCredits } from "@/app/utils/creditUnits";
import styles from "./ledger.module.css";
import { REGISTRY_LABELS, type RegistryCode } from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";
import { unwrapLedgerEnvelope } from "./utils/unwrapLedgerEnvelope";
import type { ActivityType } from "./utils/normalizeActivity";
import { ACTIVITY_TYPE_LABELS } from "./utils/normalizeActivity";

const { Text, Title, Paragraph } = Typography;

function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MockCertificate() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const type = (searchParams.get("type") || "transfer") as ActivityType;
  const id = searchParams.get("id") || "";
  const registry = (searchParams.get("registry") || LEDGER_ACTIVE_REGISTRY) as RegistryCode;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!id) {
      setError("Certificate ID is missing");
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        let res;
        if (type === "transfer") {
          res = await getLedgerTransfer(registry, id);
        } else if (type === "delivery") {
          res = await getLedgerDelivery(registry, id);
        } else {
          res = await getLedgerRetirement(registry, id);
        }
        if (!res?.success) {
          throw new Error((res as { message?: string })?.message || "Failed to load certificate");
        }
        const data = unwrapLedgerEnvelope<Record<string, unknown>>(res.data);
        if (!cancelled) setRecord(data);
      } catch (err) {
        if (!cancelled) {
          setRecord(null);
          setError(err instanceof Error ? err.message : "Failed to load certificate");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [id, registry, type]);

  const goToActivity = () => {
    router.push(`/ledger?tab=activity&registry=${registry}`);
  };

  if (loading) {
    return (
      <div className={styles.overviewLoading}>
        <Spin size="large" />
        <Text type="secondary">Loading certificate…</Text>
      </div>
    );
  }

  if (error || !record) {
    return (
      <Alert
        type="error"
        showIcon
        message="Certificate unavailable"
        description={error || "Could not load this certificate."}
        action={<Button size="small" onClick={goToActivity}>Back to activity</Button>}
      />
    );
  }

  const dateKey = type === "transfer" ? "transferred_at" : type === "delivery" ? "delivered_at" : "retired_at";
  const creditKgs =
    type === "delivery"
      ? parseCreditQuantity((record.credit_batch_size_total as { credit_kgs?: number }) || {})
      : 0;

  const counterparty =
    type === "transfer"
      ? (record.to_organisation as { name?: string })?.name
      : type === "delivery"
        ? (record.to_organisation as { name?: string })?.name
        : (record.beneficiary_organisation as { name?: string })?.name;

  return (
    <div className={styles.wizardPanel}>
      <div className={styles.tabBadge}>
        <FileProtectOutlined />
        <span>Registry certificate</span>
      </div>

      <Title level={4} className={styles.overviewTitle}>
        {ACTIVITY_TYPE_LABELS[type]} certificate
      </Title>
      <Paragraph type="secondary">
        Sandbox mock certificate hosted on MinRV. Production uses Isometric-hosted certificate URLs.
      </Paragraph>

      <Alert
        type="success"
        showIcon
        className={styles.confirmAlert}
        message="Verified (sandbox simulation)"
        description={`${REGISTRY_LABELS[registry]} · ${id}`}
      />

      <dl className={styles.confirmList}>
        <div className={styles.confirmRow}>
          <Text type="secondary">Transaction ID</Text>
          <Text code className={styles.batchId}>{id}</Text>
        </div>
        <div className={styles.confirmRow}>
          <Text type="secondary">Date</Text>
          <Text strong>{formatDate(record[dateKey] as string | undefined)}</Text>
        </div>
        {counterparty && (
          <div className={styles.confirmRow}>
            <Text type="secondary">Counterparty</Text>
            <Text strong>{counterparty}</Text>
          </div>
        )}
        {creditKgs > 0 && (
          <div className={styles.confirmRow}>
            <Text type="secondary">Amount</Text>
            <Text strong>{formatCredits(creditKgs)}</Text>
          </div>
        )}
        {record.notes != null && String(record.notes).trim() !== "" && (
          <div className={styles.confirmRow}>
            <Text type="secondary">Notes</Text>
            <Text>{String(record.notes)}</Text>
          </div>
        )}
      </dl>

      <div className={styles.wizardFooter}>
        <Button onClick={goToActivity}>Back to activity</Button>
      </div>
    </div>
  );
}
