"use client";

import React from "react";
import { ExperimentOutlined } from "@ant-design/icons";
import { useAppContext } from "@/context/AppContext";

/**
 * SandboxBanner
 *
 * Displays a persistent, high-contrast notice at the top of every process-flow
 * page whenever the currently-selected project is flagged as `is_sandbox`
 * in the `project_lifecycle_state` table. The copy is intentionally
 * unambiguous so nobody ever confuses a sandbox-issued Isometric credit with
 * a production VCM credit.
 */
const SandboxBanner: React.FC = () => {
  const { isSandbox, sandboxStage } = useAppContext();
  if (!isSandbox) return null;

  return (
    <div
      role="alert"
      style={{
        width: "100%",
        padding: "10px 20px",
        background:
          "linear-gradient(90deg, #fff7ed 0%, #ffedd5 50%, #fff7ed 100%)",
        borderBottom: "1.5px solid #fdba74",
        borderTop: "1.5px solid #fdba74",
        color: "#9a3412",
        fontSize: 13,
        fontWeight: 600,
        display: "flex",
        alignItems: "center",
        gap: 12,
        position: "sticky",
        top: 0,
        zIndex: 1200,
        boxShadow: "0 2px 6px rgba(234, 88, 12, 0.12)",
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 26,
          height: 26,
          borderRadius: 7,
          background: "#fb923c",
          color: "#fff",
          flexShrink: 0,
        }}
      >
        <ExperimentOutlined style={{ fontSize: 14 }} />
      </div>
      <span style={{ letterSpacing: 0.3 }}>
        SANDBOX / TEST PROJECT —
      </span>
      <span style={{ fontWeight: 500, color: "#7c2d12" }}>
        Credits issued for this project are Isometric <em>sandbox</em> credits
        for integration testing only. They are <strong>not</strong> tradable
        VCM credits.
      </span>
      {sandboxStage && (
        <span
          style={{
            marginLeft: "auto",
            padding: "2px 10px",
            borderRadius: 6,
            background: "#fff",
            border: "1px solid #fdba74",
            fontSize: 11,
            fontWeight: 700,
            color: "#c2410c",
            textTransform: "uppercase",
            letterSpacing: 0.5,
          }}
        >
          Stage: {sandboxStage.replace(/_/g, " ")}
        </span>
      )}
    </div>
  );
};

export default SandboxBanner;
