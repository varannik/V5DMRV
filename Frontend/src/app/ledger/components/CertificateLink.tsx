"use client";

import React from "react";
import { Button } from "antd";
import { LinkOutlined } from "@ant-design/icons";
import Link from "next/link";
import { resolveCertificateHref, isInternalCertificateHref } from "../utils/resolveCertificateHref";
import { LEDGER_ACTIVE_REGISTRY } from "../utils/registryConnection";

interface CertificateLinkProps {
  url?: string | null;
  label?: string;
}

export default function CertificateLink({ url, label = "View certificate" }: CertificateLinkProps) {
  if (!url) return null;

  const href = resolveCertificateHref(url, LEDGER_ACTIVE_REGISTRY);
  const internal = isInternalCertificateHref(href);

  if (internal) {
    return (
      <Link href={href}>
        <Button type="link" icon={<LinkOutlined />} style={{ paddingInline: 0 }}>
          {label}
        </Button>
      </Link>
    );
  }

  return (
    <Button
      type="link"
      icon={<LinkOutlined />}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      style={{ paddingInline: 0 }}
    >
      {label}
    </Button>
  );
}
