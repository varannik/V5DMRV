"use client";

import React from "react";
import { Alert, Button } from "antd";
import styles from "../v3.module.css";

interface V3ErrorBoundaryProps {
  children: React.ReactNode;
  title?: string;
  onReset?: () => void;
}

interface V3ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export default class V3ErrorBoundary extends React.Component<
  V3ErrorBoundaryProps,
  V3ErrorBoundaryState
> {
  state: V3ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): V3ErrorBoundaryState {
    return { hasError: true, message: error.message || "Something went wrong." };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[V3ErrorBoundary]", error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className={styles.errorBoundary}>
          <Alert
            type="error"
            showIcon
            message={this.props.title || "This section failed to load"}
            description={this.state.message}
            action={
              <Button size="small" onClick={this.handleReset}>
                Try again
              </Button>
            }
          />
        </div>
      );
    }

    return this.props.children;
  }
}
