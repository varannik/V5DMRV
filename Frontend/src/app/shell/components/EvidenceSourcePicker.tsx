"use client";

import React from "react";
import { Select, Typography } from "antd";
import Link from "next/link";
import type { RegistryEvidenceArtifact } from "@/app/shell/registry/types";

interface EvidenceSourcePickerProps {
  artifacts: RegistryEvidenceArtifact[];
  value: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
  evidenceHref?: string | null;
  label?: string;
  emptyHint?: string;
}

/** Shared multi-select for linking evidence artifacts to measured values. */
export default function EvidenceSourcePicker({
  artifacts,
  value,
  onChange,
  loading = false,
  evidenceHref,
  label = "Evidence sources",
  emptyHint,
}: EvidenceSourcePickerProps) {
  return (
    <div>
      <label style={{ display: "block", marginBottom: 4 }}>{label}</label>
      {loading ? (
        <Typography.Text type="secondary">Loading…</Typography.Text>
      ) : artifacts.length === 0 ? (
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {emptyHint || "No synced sources yet."}{" "}
          {evidenceHref ? (
            <Link href={evidenceHref}>Sync documents in Evidence</Link>
          ) : null}
        </Typography.Paragraph>
      ) : (
        <Select
          mode="multiple"
          style={{ width: "100%" }}
          placeholder="Select evidence sources"
          value={value}
          onChange={onChange}
          options={artifacts.map((a) => ({
            value: a.id,
            label: a.displayName || a.filename || a.id,
          }))}
        />
      )}
    </div>
  );
}
