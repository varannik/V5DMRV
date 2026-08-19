"use client";

import React, { useCallback, useRef } from "react";
import Link from "next/link";
import styles from "../v3.module.css";

export interface V3TabNavItem<T extends string> {
  key: T;
  label: string;
  href: string;
}

interface V3TabNavProps<T extends string> {
  items: V3TabNavItem<T>[];
  activeKey: T;
  ariaLabel: string;
}

export default function V3TabNav<T extends string>({
  items,
  activeKey,
  ariaLabel,
}: V3TabNavProps<T>) {
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);

  const focusTab = useCallback((index: number) => {
    const tab = tabRefs.current[index];
    tab?.focus();
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
    let nextIndex = index;
    switch (event.key) {
      case "ArrowRight":
        nextIndex = (index + 1) % items.length;
        break;
      case "ArrowLeft":
        nextIndex = (index - 1 + items.length) % items.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = items.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    focusTab(nextIndex);
  };

  return (
    <nav className={styles.entryTabNav} aria-label={ariaLabel}>
      <div role="tablist" className={styles.tabList}>
        {items.map((tab, index) => {
          const isActive = activeKey === tab.key;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              role="tab"
              id={`v3-tab-${tab.key}`}
              aria-selected={isActive}
              aria-controls={`v3-tabpanel-${tab.key}`}
              tabIndex={isActive ? 0 : -1}
              className={`${styles.entryTabLink} ${
                isActive ? styles.entryTabLinkActive : ""
              }`}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
