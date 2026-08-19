"use client";

import { useEffect } from "react";

const RELOAD_FLAG = "minrv-chunk-reload-attempted";

function isChunkLoadFailure(reason: unknown): boolean {
  if (reason instanceof Error) {
    return (
      reason.name === "ChunkLoadError" ||
      /Loading chunk [\d]+ failed/i.test(reason.message)
    );
  }
  if (typeof reason === "string") {
    return /ChunkLoadError|Loading chunk [\d]+ failed/i.test(reason);
  }
  return false;
}

/** Reload once when a stale deploy leaves the browser requesting missing webpack chunks. */
export default function ChunkLoadRecovery() {
  useEffect(() => {
    const tryRecover = (reason: unknown) => {
      if (!isChunkLoadFailure(reason)) return;
      if (sessionStorage.getItem(RELOAD_FLAG)) return;
      sessionStorage.setItem(RELOAD_FLAG, "1");
      window.location.reload();
    };

    const onError = (event: ErrorEvent) => {
      tryRecover(event.error ?? event.message);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      tryRecover(event.reason);
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    const clearFlagTimer = window.setTimeout(() => {
      sessionStorage.removeItem(RELOAD_FLAG);
    }, 5000);

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      window.clearTimeout(clearFlagTimer);
    };
  }, []);

  return null;
}
