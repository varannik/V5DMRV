"use client";
import React, { useState } from "react";
import styles from "./subscription.module.css";
import { motion } from "framer-motion";
import { FiCheckCircle } from "react-icons/fi";
import { message } from "antd";
import clsx from "clsx";

interface Plan {
  title: string;
  subtitle: string;
  monthlyPrice: number;
  yearlyPrice: number;
  features: string[];
  recommended?: boolean;
}

// Yearly price reflects ~2 months free vs paying monthly for 12.
const plans: Plan[] = [
  {
    title: "Basic",
    subtitle: "Free / Entry Level",
    monthlyPrice: 0,
    yearlyPrice: 0,
    features: [
      "Carbon footprint calculator",
      "Track daily/monthly CO₂ emissions",
      "Educational resources & tips",
      "Limited offset project access (view only)",
      "Basic monthly emission report",
    ],
  },
  {
    title: "Standard",
    subtitle: "Individual / Small Teams",
    monthlyPrice: 29,
    yearlyPrice: 290,
    features: [
      "Advanced emission tracking (transport, utilities, lifestyle)",
      "Device & app integrations (wearables, meters)",
      "Option to purchase verified carbon offsets",
      "Personalized insights & reduction tips",
      "Shareable sustainability badge/certificate",
    ],
  },
  {
    title: "Business",
    subtitle: "SMEs / Startups",
    monthlyPrice: 199,
    yearlyPrice: 1990,
    recommended: true,
    features: [
      "Multi-user accounts",
      "Scope 1 & 2 emission tracking",
      "Scope 3 estimates (supply chain)",
      "API Integrations (ERP/Accounting/HR)",
      "Quarterly performance dashboards",
      "Access to verified carbon offset projects",
      "Downloadable ESG/CSR reports",
    ],
  },
  {
    title: "Enterprise",
    subtitle: "Corporate / Large Scale",
    monthlyPrice: 0,
    yearlyPrice: 0,
    features: [
      "Complete Scope 1, 2 & 3 emission tracking",
      "Real-time dashboards & benchmarking",
      "Bulk data upload + API support",
      "Science-Based Targets (SBTi) alignment tools",
      "Forecasts & net-zero roadmap planning",
      "Dedicated consultant support",
      "Custom branded sustainability reports",
      "Integration with global registries (Verra, Gold Standard, etc.)",
    ],
  },
];

const formatPrice = (plan: Plan, billing: "monthly" | "yearly"): string => {
  const value = billing === "monthly" ? plan.monthlyPrice : plan.yearlyPrice;
  if (value === 0) return plan.title === "Basic" ? "Free" : "Contact us";
  return `$${value.toLocaleString()}`;
};

const SubscriptionPlans: React.FC = () => {
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");

  const handleSelect = (plan: Plan) => {
    if (plan.title === "Enterprise") {
      message.info(
        "Enterprise plans are custom-scoped. Our team will reach out to schedule a discovery call."
      );
      return;
    }
    if (plan.title === "Basic") {
      message.success(
        "Basic is free — create an account to start tracking emissions."
      );
      return;
    }
    message.loading({
      content: `Redirecting to checkout for ${plan.title} (${billing})…`,
      duration: 1.2,
    });
  };

  return (
    <div className={styles.Subscription}>
      <div className={styles.mainCon}>
        <div className={styles.innerCon}>
          <div className={styles.lading_logo}>
            <span className={styles.logo_highlight}>MinRV</span>
          </div>
          <h2 className={styles.title}>Choose Your Subscription</h2>

          {/* Toggle */}
          <div className={styles.toggleWrapper}>
            <button
              className={`${styles.toggleBtn} ${
                billing === "monthly" ? styles.active : ""
              }`}
              onClick={() => setBilling("monthly")}
            >
              Monthly
            </button>
            <button
              className={`${styles.toggleBtn} ${
                billing === "yearly" ? styles.active : ""
              }`}
              onClick={() => setBilling("yearly")}
            >
              Yearly
            </button>
            <motion.div
              initial={{ left: 0 }}
              animate={{ left: billing === "monthly" ? "0%" : "50%" }}
              transition={{ duration: 0.3, ease: "easeInOut" }}
              className={styles.movingObj}
            />
          </div>

          {/* Plans */}
          <div className={styles.plansGrid}>
            {plans.map((plan, i) => (
              <div
                key={i}
                className={clsx(
                  styles.borderDiv,
                  plan.recommended ? styles.recommended : ""
                )}
              >
                <div
                  className={`${styles.card} ${
                    plan.recommended ? styles.recommended : ""
                  }`}
                >
                  {plan.recommended && (
                    <span className={styles.recommendBadge}>Recommended</span>
                  )}

                  <h3 className={styles.planTitle}>{plan.title}</h3>
                  <p className={styles.subtitle}>{plan.subtitle}</p>
                  <p className={styles.price}>
                    {formatPrice(plan, billing)}
                    {plan.monthlyPrice > 0 && (
                      <span className={styles.per}>
                        /{billing === "monthly" ? "Month" : "Year"}
                      </span>
                    )}
                  </p>

                  <div className={styles.List}>
                    <ul className={styles.features}>
                      {plan.features.map((f, idx) => (
                        <li key={idx}>
                          <FiCheckCircle className={styles.icon} />
                          {f}
                        </li>
                      ))}
                    </ul>

                    <button
                      className={styles.selectBtn}
                      onClick={() => handleSelect(plan)}
                      type="button"
                    >
                      {plan.title === "Enterprise"
                        ? "Contact sales"
                        : plan.title === "Basic"
                        ? "Get started"
                        : `Select ${plan.title}`}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* <div className={styles.gradientBg}></div> */}

      <div className={styles.leftObj}></div>
      <div className={styles.rightObj}></div>
    </div>
  );
};

export default SubscriptionPlans;
