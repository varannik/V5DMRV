"use client";

import { useEffect } from "react";
import { Alert, Button } from "antd";
import styles from "./v3.module.css";

export default function V3Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[V3 route error]", error);
  }, [error]);

  return (
    <div className={styles.errorBoundary}>
      <Alert
        type="error"
        showIcon
        message="Certify workspace error"
        description={error.message || "The V3 workspace encountered an unexpected error."}
        action={
          <Button type="primary" size="small" onClick={reset}>
            Reload workspace
          </Button>
        }
      />
    </div>
  );
}
