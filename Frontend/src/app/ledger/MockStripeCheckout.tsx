"use client";

import React from "react";
import { Alert, Button, Typography } from "antd";
import { CreditCardOutlined } from "@ant-design/icons";
import { useSearchParams } from "next/navigation";
import { formatCredits } from "@/app/utils/creditUnits";
import styles from "./ledger.module.css";
import { LEDGER_ACTIVE_REGISTRY } from "./utils/registryConnection";

const { Text, Title, Paragraph } = Typography;

const FREQUENCY_LABELS: Record<string, string> = {
  one_time: "One-time purchase",
  monthly: "Monthly subscription",
  yearly: "Yearly subscription",
};

/**
 * Sandbox-only stand-in for Stripe-hosted checkout when using the mock Isometric provider.
 * Real production checkout redirects to Stripe; mock redirects here instead.
 */
export default function MockStripeCheckout() {
  const searchParams = useSearchParams();

  const session = searchParams.get("session") || "mock-session";
  const kg = Number(searchParams.get("kg") || 0);
  const frequency = searchParams.get("frequency") || "one_time";
  const successUrl =
    searchParams.get("success_url") ||
    `/ledger?tab=buy-success&registry=${LEDGER_ACTIVE_REGISTRY}`;
  const cancelUrl =
    searchParams.get("cancel_url") ||
    `/ledger?tab=buy-cancel&registry=${LEDGER_ACTIVE_REGISTRY}`;

  const complete = () => {
    window.location.href = successUrl;
  };

  const cancel = () => {
    window.location.href = cancelUrl;
  };

  return (
    <div className={styles.wizardPanel}>
      <div className={styles.tabBadge}>
        <CreditCardOutlined />
        <span>Mock Stripe checkout</span>
      </div>

      <Title level={4} className={styles.overviewTitle}>
        Complete sandbox payment
      </Title>
      <Paragraph type="secondary">
        The mock Isometric provider does not call Stripe. This page simulates the hosted
        checkout step — production uses a real Stripe URL from the Registry API.
      </Paragraph>

      <Alert
        type="info"
        showIcon
        className={styles.confirmAlert}
        message="Sandbox simulation"
        description="Use the test card below, then confirm payment to return to MinRV."
      />

      <dl className={styles.confirmList}>
        <div className={styles.confirmRow}>
          <Text type="secondary">Session</Text>
          <Text code className={styles.batchId}>{session}</Text>
        </div>
        <div className={styles.confirmRow}>
          <Text type="secondary">Amount</Text>
          <Text strong>{kg > 0 ? formatCredits(kg) : "—"}</Text>
        </div>
        <div className={styles.confirmRow}>
          <Text type="secondary">Frequency</Text>
          <Text strong>{FREQUENCY_LABELS[frequency] || frequency}</Text>
        </div>
        <div className={styles.confirmRow}>
          <Text type="secondary">Test card</Text>
          <Text code>4242 4242 4242 4242</Text>
        </div>
      </dl>

      <div className={styles.wizardFooter}>
        <Button onClick={cancel}>Cancel payment</Button>
        <Button type="primary" icon={<CreditCardOutlined />} onClick={complete}>
          Pay with test card
        </Button>
      </div>
    </div>
  );
}
