"use client";

import { useEffect, useState } from "react";
import styles from "./loading.module.css";

export default function LoadingComponent() {
  const [dots, setDots] = useState("");

  useEffect(() => {
    const interval = setInterval(() => {
      setDots((prev) => (prev.length >= 3 ? "" : prev + "."));
    }, 500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className={styles.splashContainer}>
      {/* Animated Background */}
      <div className={styles.backgroundAnimation}>
        <div className={styles.circle1}></div>
        <div className={styles.circle2}></div>
        <div className={styles.circle3}></div>
      </div>

      {/* Main Content */}
      <div className={styles.content}>
        {/* Brand Name */}
        <h1 className={styles.brandName}>
          Min<span className={styles.brandAccent}>RV</span>
        </h1>
        <p className={styles.tagline}>Measurement & Reporting Verification</p>

        {/* Loading Text */}
        <div className={styles.loadingText}>
          <span>Loading your workspace</span>
          <span className={styles.dots}>{dots}</span>
        </div>

        {/* Progress Bar */}
        <div className={styles.progressBar}>
          <div className={styles.progressFill}></div>
        </div>

        {/* Version Info */}
        <p className={styles.version}>Version 1.0.0</p>
      </div>
    </div>
  );
}
