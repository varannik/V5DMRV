"use client";

import React, { useState } from "react";
import { Tabs } from "antd";
import {
  DashboardOutlined,
  SafetyCertificateOutlined,
  ApartmentOutlined,
  NodeIndexOutlined,
  GlobalOutlined,
  ApiOutlined,
  ShareAltOutlined,
  AuditOutlined,
  CheckSquareOutlined,
  CreditCardOutlined,
  EyeOutlined,
  AppstoreOutlined,
  MailOutlined,
} from "@ant-design/icons";
import IsometricDashboard from "./IsometricDashboard";
import VerificationStatus from "./VerificationStatus";
import DataFlowVisualization from "../DataFlow/DataFlowVisualization";
import CreditLifecycleTracker from "../CreditLifecycle/CreditLifecycleTracker";
import RegulatoryReportGenerator from "../Reports/RegulatoryReportGenerator";
import WebhookSettings from "../Settings/WebhookSettings";
import BuyerPortfolioGenerator from "../Portfolio/BuyerPortfolioGenerator";
import ValidationProgress from "./ValidationProgress";
import VerificationProgress from "./VerificationProgress";
import IssuanceLedger from "../Registry/IssuanceLedger";
import CustomerOverview from "../Overview/CustomerOverview";
import IssuesInbox from "../Issues/IssuesInbox";
import SandboxVerificationRequest from "./SandboxVerificationRequest";

const IsometricRegistryHub: React.FC = () => {
  const [activeTab, setActiveTab] = useState("overview");

  const items = [
    {
      key: "overview",
      label: <span><EyeOutlined /> Overview</span>,
      children: <CustomerOverview />,
    },
    {
      key: "dashboard",
      label: <span><DashboardOutlined /> Dashboard</span>,
      children: <IsometricDashboard />,
    },
    {
      key: "validation",
      label: <span><CheckSquareOutlined /> Validation</span>,
      children: <ValidationProgress />,
    },
    {
      key: "verification",
      label: <span><SafetyCertificateOutlined /> Verification</span>,
      children: <VerificationStatus />,
    },
    {
      key: "verification-progress",
      label: <span><AppstoreOutlined /> Verification Progress</span>,
      children: <VerificationProgress />,
    },
    {
      key: "issuance",
      label: <span><CreditCardOutlined /> Issuance Ledger</span>,
      children: <IssuanceLedger />,
    },
    {
      key: "lifecycle",
      label: <span><NodeIndexOutlined /> Credit Lifecycle</span>,
      children: <CreditLifecycleTracker />,
    },
    {
      key: "issues",
      label: <span><AuditOutlined /> Issues</span>,
      children: <IssuesInbox />,
    },
    {
      key: "sandbox-request",
      label: <span><MailOutlined /> Request Sandbox Issuance</span>,
      children: <SandboxVerificationRequest />,
    },
    {
      key: "regulatory",
      label: <span><GlobalOutlined /> Regulatory Reports</span>,
      children: <RegulatoryReportGenerator />,
    },
    {
      key: "portfolio",
      label: <span><ShareAltOutlined /> Buyer Portfolio</span>,
      children: <BuyerPortfolioGenerator />,
    },
    {
      key: "webhooks",
      label: <span><ApiOutlined /> Webhooks</span>,
      children: <WebhookSettings />,
    },
    {
      key: "dataflow",
      label: <span><ApartmentOutlined /> Data Flow</span>,
      children: <DataFlowVisualization />,
    },
  ];

  return (
    <div style={{ width: "100%" }}>
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={items}
        size="large"
        type="card"
        style={{ width: "100%" }}
        tabBarStyle={{ flexWrap: "wrap" }}
      />
    </div>
  );
};

export default IsometricRegistryHub;
