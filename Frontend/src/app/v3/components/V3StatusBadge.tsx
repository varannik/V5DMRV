"use client";

import React from "react";
import styles from "../v3.module.css";

type BadgeVariant = "draft" | "removal" | "submitted" | "verified" | "default" | "missing";

interface V3StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
}

export default function V3StatusBadge({ label, variant = "default" }: V3StatusBadgeProps) {
  return (
    <span className={`${styles.statusBadge} ${styles[`statusBadge_${variant}`]}`}>
      {label}
    </span>
  );
}
