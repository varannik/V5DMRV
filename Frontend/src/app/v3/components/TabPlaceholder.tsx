"use client";

import React from "react";
import styles from "../v3.module.css";
import { V3_TAB_LABELS, type V3Tab } from "../types/v3";

interface TabPlaceholderProps {
  tab: V3Tab;
  projectName?: string;
}

export default function TabPlaceholder({ tab, projectName }: TabPlaceholderProps) {
  return (
    <div className={styles.tabPlaceholder}>
      <h2>{V3_TAB_LABELS[tab]}</h2>
      <p>
        {projectName
          ? `Content for ${projectName} will be implemented in the next phase.`
          : "Select a project to view this tab."}
      </p>
    </div>
  );
}
