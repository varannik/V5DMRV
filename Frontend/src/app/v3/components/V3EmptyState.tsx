"use client";

import React from "react";
import Link from "next/link";
import { Button } from "antd";
import styles from "../v3.module.css";

interface V3EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
}

export default function V3EmptyState({
  title,
  description,
  actionLabel,
  actionHref,
}: V3EmptyStateProps) {
  return (
    <div className={styles.selectProjectPrompt}>
      <h2>{title}</h2>
      <p>{description}</p>
      {actionLabel && actionHref ? (
        <Link href={actionHref} style={{ marginTop: 16 }}>
          <Button type="primary">{actionLabel}</Button>
        </Link>
      ) : null}
    </div>
  );
}
