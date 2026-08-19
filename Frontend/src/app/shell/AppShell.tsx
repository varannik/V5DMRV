"use client";

import React from "react";
import TopBar from "./TopBar";
import ProjectSidebar from "./ProjectSidebar";
import { RegistryProvider } from "./registry/RegistryContext";
import styles from "./shell.module.css";

/** P4 — deprecation banner removed; /process always redirects. */
export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <RegistryProvider>
      <div className={styles.shellRoot}>
        <TopBar />
        <div className={styles.bodyRow}>
          <ProjectSidebar />
          <div className={styles.mainPane}>
            <div className={`content-inner ${styles.contentInner}`}>{children}</div>
          </div>
        </div>
      </div>
    </RegistryProvider>
  );
}
