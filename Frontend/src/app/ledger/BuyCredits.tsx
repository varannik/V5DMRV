"use client";

import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  InputNumber,
  Select,
  Spin,
  Typography,
  message,
} from "antd";
import { ShoppingCartOutlined } from "@ant-design/icons";
import { useRouter, useSearchParams } from "next/navigation";
import { createLedgerCheckout, getLedgerStripeConfig } from "@/app/services/api/ledgerAPI";
import type { IsometricCheckoutFrequency } from "@/app/services/api/isometricTypes";
import { formatCredits, tonnesToKg } from "@/app/utils/creditUnits";
import styles from "./ledger.module.css";
import { REGISTRY_LABELS, type LedgerRegistry } from "./types/normalizedCredit";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";
import { unwrapLedgerEnvelope } from "./utils/unwrapLedgerEnvelope";

const { Text, Title, Paragraph } = Typography;

const FREQUENCY_OPTIONS: { value: IsometricCheckoutFrequency; label: string }[] = [
  { value: "one_time", label: "One-time purchase" },
  { value: "monthly", label: "Monthly subscription" },
  { value: "yearly", label: "Yearly subscription" },
];

interface BuyCreditsProps {
  activeRegistry: LedgerRegistry;
}

export default function BuyCredits({ activeRegistry }: BuyCreditsProps) {
  const registry = activeRegistry === "all" ? LEDGER_ACTIVE_REGISTRY : activeRegistry;
  const [configLoading, setConfigLoading] = useState(true);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [tonnes, setTonnes] = useState<number | null>(1);
  const [frequency, setFrequency] = useState<IsometricCheckoutFrequency>("one_time");
  const [isometricTerms, setIsometricTerms] = useState(false);
  const [supplierTerms, setSupplierTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadConfig() {
      setConfigLoading(true);
      setConfigError(null);
      try {
        const res = await getLedgerStripeConfig(registry);
        if (cancelled) return;
        if (!res?.success) {
          setStripeEnabled(false);
          setConfigError(
            (res as { message?: string })?.message || "Stripe checkout is not available",
          );
          return;
        }
        const config = unwrapLedgerEnvelope<{ enabled?: boolean }>(res.data);
        const enabled = config?.enabled ?? true;
        setStripeEnabled(!!enabled);
      } catch (err) {
        if (cancelled) return;
        setStripeEnabled(false);
        const msg = err instanceof Error ? err.message : "Stripe checkout is not available";
        setConfigError(msg);
      } finally {
        if (!cancelled) setConfigLoading(false);
      }
    }

    loadConfig();
    return () => {
      cancelled = true;
    };
  }, [registry]);

  const quantityKg = tonnes != null && tonnes > 0 ? tonnesToKg(tonnes) : 0;
  const canSubmit =
    stripeEnabled &&
    quantityKg >= 1 &&
    isometricTerms &&
    supplierTerms &&
    !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const res = await createLedgerCheckout(registry, {
        quantity_kg: quantityKg,
        frequency,
      });
      if (!res?.success) {
        throw new Error((res as { message?: string })?.message || "Checkout failed");
      }
      const checkout = unwrapLedgerEnvelope<{ url?: string }>(res.data);
      const url = checkout?.url;
      if (!url) {
        throw new Error("Checkout URL was not returned");
      }
      window.location.href = url;
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Checkout failed");
      setSubmitting(false);
    }
  };

  if (configLoading) {
    return (
      <div className={styles.overviewLoading}>
        <Spin size="large" />
        <Text type="secondary">Checking Stripe availability…</Text>
      </div>
    );
  }

  if (!stripeEnabled) {
    return (
      <div className={styles.placeholderCard}>
        <div className={styles.tabBadge}>
          <ShoppingCartOutlined />
          <span>Buy credits</span>
        </div>
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <div className={styles.emptyCopy}>
              <Text strong>Stripe checkout unavailable</Text>
              <Paragraph type="secondary" className={styles.emptyHint}>
                {configError ||
                  "Stripe Connect is not enabled for your organisation. Contact Isometric to enable credit purchases."}
              </Paragraph>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.wizardPanel}>
      <Title level={4} className={styles.overviewTitle}>
        Buy {REGISTRY_LABELS[registry]} credits
      </Title>
      <Paragraph type="secondary">
        You will be redirected to Stripe to complete payment. Sandbox test card: 4242 4242 4242 4242.
      </Paragraph>

      <div className={styles.formField}>
        <Text strong>Quantity (tCO₂e)</Text>
        <InputNumber
          min={0.001}
          step={0.1}
          value={tonnes}
          onChange={setTonnes}
          style={{ width: "100%" }}
          placeholder="Enter tonnes to purchase"
        />
        {quantityKg > 0 && (
          <Text type="secondary" className={styles.buyHint}>
            {formatCredits(quantityKg)} · {quantityKg.toLocaleString()} kg
          </Text>
        )}
      </div>

      <div className={styles.formField}>
        <Text strong>Frequency</Text>
        <Select
          value={frequency}
          onChange={setFrequency}
          options={FREQUENCY_OPTIONS}
          style={{ width: "100%" }}
        />
      </div>

      <div className={styles.termsGroup}>
        <Checkbox checked={isometricTerms} onChange={(e) => setIsometricTerms(e.target.checked)}>
          I accept Isometric&apos;s terms and conditions
        </Checkbox>
        <Checkbox checked={supplierTerms} onChange={(e) => setSupplierTerms(e.target.checked)}>
          I accept the supplier&apos;s terms and conditions
        </Checkbox>
      </div>

      <Alert
        type="info"
        showIcon
        message="Both terms must be accepted before checkout."
        className={styles.confirmAlert}
      />

      <div className={styles.wizardFooter}>
        <Button
          type="primary"
          icon={<ShoppingCartOutlined />}
          disabled={!canSubmit}
          loading={submitting}
          onClick={handleSubmit}
        >
          Continue to Stripe
        </Button>
      </div>
    </div>
  );
}

interface BuyCreditsOutcomeProps {
  variant: "success" | "cancel";
}

export function BuyCreditsOutcome({ variant }: BuyCreditsOutcomeProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const goToBuy = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", "buy");
    params.set("registry", LEDGER_ACTIVE_REGISTRY);
    router.push(`/ledger?${params.toString()}`);
  };

  const goToOverview = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", "overview");
    params.set("registry", LEDGER_ACTIVE_REGISTRY);
    router.push(`/ledger?${params.toString()}`);
  };

  if (variant === "success") {
    return (
      <div className={styles.wizardPanel}>
        <Alert
          type="success"
          showIcon
          message="Payment submitted"
          description="Your Stripe checkout completed. Credits may take a few moments to appear in your balance."
          className={styles.confirmAlert}
        />
        <div className={styles.wizardFooter}>
          <Button onClick={goToOverview}>View balance</Button>
          <Button type="primary" onClick={goToBuy}>
            Buy more credits
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.wizardPanel}>
      <Alert
        type="warning"
        showIcon
        message="Checkout cancelled"
        description="No payment was taken. You can return to buy credits when ready."
        className={styles.confirmAlert}
      />
      <div className={styles.wizardFooter}>
        <Button onClick={goToOverview}>Back to overview</Button>
        <Button type="primary" onClick={goToBuy}>
          Try again
        </Button>
      </div>
    </div>
  );
}
