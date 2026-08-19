"use client";

import React from "react";
import { Tag } from "antd";
import { REGISTRY_LABELS, type RegistryCode } from "../types/normalizedCredit";

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "success",
  SPLIT: "warning",
  RETIRED: "default",
  DELIVERED: "processing",
};

interface RegistryBadgeProps {
  registry: RegistryCode;
}

export function RegistryBadge({ registry }: RegistryBadgeProps) {
  return (
    <Tag color="orange" className="registry-badge">
      {REGISTRY_LABELS[registry]}
    </Tag>
  );
}

interface BatchStatusBadgeProps {
  status: string;
}

export function BatchStatusBadge({ status }: BatchStatusBadgeProps) {
  const key = String(status || "UNKNOWN").toUpperCase();
  return <Tag color={STATUS_COLORS[key] || "default"}>{key.replace(/_/g, " ")}</Tag>;
}
