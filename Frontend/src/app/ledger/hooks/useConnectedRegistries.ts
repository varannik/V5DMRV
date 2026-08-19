"use client";

import { useCallback, useEffect, useState } from "react";
import { getConnectedRegistries } from "@/app/services/api/ledgerAPI";
import type { RegistryCode } from "../types/normalizedCredit";
import { getDmrvConnectedRegistries } from "../utils/registryConnection";

export interface ConnectedRegistryInfo {
  registry: RegistryCode;
  tokenExpiresAt?: string | null;
  ledgerMode?: string | null;
  operations?: string[];
}

export function useConnectedRegistries() {
  const [connected, setConnected] = useState<RegistryCode[]>([]);
  const [registryInfo, setRegistryInfo] = useState<ConnectedRegistryInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const local = getDmrvConnectedRegistries();
    setConnected(local);

    try {
      const res = await getConnectedRegistries();
      const rows = (res?.data || []) as ConnectedRegistryInfo[];
      if (Array.isArray(rows) && rows.length > 0) {
        setRegistryInfo(rows);
        setConnected(rows.map((row) => row.registry).filter(Boolean));
      } else {
        setRegistryInfo(local.map((registry) => ({ registry })));
      }
    } catch {
      setRegistryInfo(local.map((registry) => ({ registry })));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();

    const onStorage = (event: StorageEvent) => {
      if (
        event.key === "verifiedRegistry" ||
        event.key === "selectedRegistry" ||
        event.key === "registry"
      ) {
        refresh();
      }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("registryVerified", refresh);

    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("registryVerified", refresh);
    };
  }, [refresh]);

  const isometricInfo = registryInfo.find((r) => r.registry === "isometric");
  const isometricTokenExpiresAt = isometricInfo?.tokenExpiresAt;
  const isometricLedgerMode = isometricInfo?.ledgerMode || "mock";

  return {
    connected,
    loading,
    refresh,
    registryInfo,
    isometricTokenExpiresAt,
    isometricLedgerMode,
  };
}
