"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react";
import { getSandboxStatus } from "@/app/services/api/parityAPI";
import type { LedgerNavTab, LedgerRegistry } from "@/app/ledger/types/normalizedCredit";
import {
  DEFAULT_V3_TAB,
  isV3Tab,
  type V3Tab,
} from "@/app/v3/types/v3";

export type WorkspaceMode = "dmrv" | "ledger" | "v3";

type AppContextType = {
  current: number;
  setCurrent: React.Dispatch<React.SetStateAction<number>>;
  formSaved: boolean;
  setFormSaved: React.Dispatch<React.SetStateAction<boolean>>;
  navigateFrom: string;
  setNavigateFrom: React.Dispatch<React.SetStateAction<string>>;
  errorReport: any | null;
  setErrorReport: React.Dispatch<React.SetStateAction<any | null>>;
  hideNav: boolean;
  setHideNav: React.Dispatch<React.SetStateAction<boolean>>;
  collapsed: boolean;
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  isSandbox: boolean;
  sandboxStage: string | null;
  refreshSandboxStatus: () => Promise<void>;
  workspaceMode: WorkspaceMode;
  setWorkspaceMode: React.Dispatch<React.SetStateAction<WorkspaceMode>>;
  ledgerTab: LedgerNavTab;
  setLedgerTab: React.Dispatch<React.SetStateAction<LedgerNavTab>>;
  ledgerRegistry: LedgerRegistry;
  setLedgerRegistry: React.Dispatch<React.SetStateAction<LedgerRegistry>>;
  v3Tab: V3Tab;
  setV3Tab: React.Dispatch<React.SetStateAction<V3Tab>>;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

interface AppProviderProps {
  children: ReactNode;
}

const readStoredWorkspaceMode = (): WorkspaceMode => {
  if (typeof window === "undefined") return "dmrv";
  const stored = localStorage.getItem("workspaceMode");
  if (stored === "ledger" || stored === "v3") return stored;
  return "dmrv";
};

const readStoredV3Tab = (): V3Tab => {
  if (typeof window === "undefined") return DEFAULT_V3_TAB;
  const stored = localStorage.getItem("v3LastTab");
  return isV3Tab(stored) ? stored : DEFAULT_V3_TAB;
};

const readStoredLedgerTab = (): LedgerNavTab => {
  if (typeof window === "undefined") return "overview";
  const stored = localStorage.getItem("ledgerTab");
  const allowed: LedgerNavTab[] = [
    "overview",
    "batches",
    "deliver",
    "transfer",
    "retire",
    "activity",
    "buy",
  ];
  return allowed.includes(stored as LedgerNavTab) ? (stored as LedgerNavTab) : "overview";
};

const readStoredLedgerRegistry = (): LedgerRegistry => {
  if (typeof window === "undefined") return "isometric";
  const stored = localStorage.getItem("ledgerRegistry");
  if (stored === "puro" || stored === "verra" || stored === "all") return stored;
  return "isometric";
};

export const AppContextProvider: React.FC<AppProviderProps> = ({
  children,
}) => {
  const [current, setCurrent] = useState<number>(0);
  const [formSaved, setFormSaved] = useState<boolean>(false);
  const [navigateFrom, setNavigateFrom] = useState<string>("");
  const [errorReport, setErrorReport] = useState<any | null>(null);
  const [hideNav, setHideNav] = useState<boolean>(false);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [isSandbox, setIsSandbox] = useState<boolean>(false);
  const [sandboxStage, setSandboxStage] = useState<string | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("dmrv");
  const [ledgerTab, setLedgerTab] = useState<LedgerNavTab>("overview");
  const [ledgerRegistry, setLedgerRegistry] = useState<LedgerRegistry>("isometric");
  const [v3Tab, setV3Tab] = useState<V3Tab>(DEFAULT_V3_TAB);

  useEffect(() => {
    setWorkspaceMode(readStoredWorkspaceMode());
    setLedgerTab(readStoredLedgerTab());
    setLedgerRegistry(readStoredLedgerRegistry());
    setV3Tab(readStoredV3Tab());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem("workspaceMode", workspaceMode);
  }, [workspaceMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem("ledgerTab", ledgerTab);
  }, [ledgerTab]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem("ledgerRegistry", ledgerRegistry);
  }, [ledgerRegistry]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem("v3LastTab", v3Tab);
  }, [v3Tab]);

  const refreshSandboxStatus = useCallback(async () => {
    if (typeof window === "undefined") return;
    const projectId = localStorage.getItem("selectedProjectId");
    if (!projectId) {
      setIsSandbox(false);
      setSandboxStage(null);
      return;
    }
    try {
      const resp = await getSandboxStatus(projectId);
      setIsSandbox(!!resp?.isSandbox);
      setSandboxStage(resp?.stage || null);
    } catch {
      // Silent — the sandbox endpoint is non-critical.
    }
  }, []);

  useEffect(() => {
    refreshSandboxStatus();

    if (typeof window === "undefined") return;
    const onProjectChanged = () => { refreshSandboxStatus(); };
    window.addEventListener("projectUpdated", onProjectChanged);
    window.addEventListener("sandboxFlagChanged", onProjectChanged);
    window.addEventListener("storage", (e) => {
      if (e.key === "selectedProjectId") refreshSandboxStatus();
    });
    return () => {
      window.removeEventListener("projectUpdated", onProjectChanged);
      window.removeEventListener("sandboxFlagChanged", onProjectChanged);
    };
  }, [refreshSandboxStatus]);

  return (
    <AppContext.Provider
      value={{
        current,
        setCurrent,
        formSaved,
        setFormSaved,
        navigateFrom,
        setNavigateFrom,
        errorReport,
        setErrorReport,
        hideNav,
        setHideNav,
        collapsed,
        setCollapsed,
        isSandbox,
        sandboxStage,
        refreshSandboxStatus,
        workspaceMode,
        setWorkspaceMode,
        ledgerTab,
        setLedgerTab,
        ledgerRegistry,
        setLedgerRegistry,
        v3Tab,
        setV3Tab,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useAppContext must be used within AppContextProvider");
  }
  return context;
};
