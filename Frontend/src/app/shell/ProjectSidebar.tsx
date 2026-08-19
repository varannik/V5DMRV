"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AppstoreOutlined,
  BarChartOutlined,
  CheckSquareOutlined,
  CreditCardOutlined,
  ExperimentOutlined,
  FileProtectOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  HomeOutlined,
  MenuFoldOutlined,
  SettingOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import clsx from "clsx";
import { useAppContext } from "@/context/AppContext";
import { listIssues } from "@/app/services/api/parityAPI";
import { useRegistryOptional } from "./registry/RegistryContext";
import { getRegistryManifest } from "./registry/manifests";
import { isRegistryId, type RegistryNavKey } from "./registry/types";
import { registryProjectPath } from "./types";
import styles from "./shell.module.css";

const ICONS: Record<RegistryNavKey, React.ReactNode> = {
  overview: <HomeOutlined />,
  setup: <SettingOutlined />,
  monitoring: <BarChartOutlined />,
  quantification: <ExperimentOutlined />,
  emissions: <ThunderboltOutlined />,
  evidence: <FolderOpenOutlined />,
  preflight: <CheckSquareOutlined />,
  statements: <FileTextOutlined />,
  submissions: <FileProtectOutlined />,
};

function parseWorkspacePath(pathname: string | null): {
  registry: string | null;
  projectId: string | null;
  navKey: RegistryNavKey | null;
} {
  if (!pathname) return { registry: null, projectId: null, navKey: null };
  const match = pathname.match(/^\/r\/([^/]+)\/p\/([^/]+)(?:\/([^/]+))?/);
  if (match) {
    const navKey = match[3] as RegistryNavKey | undefined;
    return {
      registry: match[1],
      projectId: decodeURIComponent(match[2]),
      navKey: navKey || "overview",
    };
  }
  const legacy = pathname.match(/^\/p\/([^/]+)(?:\/([^/]+))?/);
  if (legacy) {
    return {
      registry: "isometric",
      projectId: decodeURIComponent(legacy[1]),
      navKey: (legacy[2] as RegistryNavKey) || "overview",
    };
  }
  return { registry: null, projectId: null, navKey: null };
}

export default function ProjectSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { hideNav, setHideNav, collapsed: isCollapsed, setCollapsed } = useAppContext();
  const registryCtx = useRegistryOptional();

  const { registry: pathRegistry, projectId, navKey } = useMemo(
    () => parseWorkspacePath(pathname),
    [pathname],
  );

  const registry = isRegistryId(pathRegistry)
    ? pathRegistry
    : registryCtx?.registry ?? "isometric";
  const manifest = registryCtx?.manifest ?? getRegistryManifest(registry);
  const active = navKey && manifest.nav.some((i) => i.key === navKey) ? navKey : null;
  const inProject = Boolean(projectId);
  const [findingsBadge, setFindingsBadge] = useState(0);

  useEffect(() => {
    if (!projectId || registry !== "isometric") {
      setFindingsBadge(0);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await listIssues(projectId, "open");
        const issues = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.issues)
            ? res.issues
            : [];
        if (!cancelled) setFindingsBadge(issues.length);
      } catch {
        if (!cancelled) setFindingsBadge(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, pathname, registry]);

  const sidebarClass = clsx(
    styles.sidebar,
    isCollapsed && styles.sidebarCollapsed,
    hideNav && styles.sidebarHidden,
  );

  const go = (href: string) => {
    router.push(href);
    if (typeof window !== "undefined" && window.innerWidth < 1200) {
      setHideNav(true);
    }
  };

  return (
    <aside className={sidebarClass}>
      {!isCollapsed && !hideNav && (
        <button
          type="button"
          className={styles.collapseToggle}
          onClick={() => {
            if (typeof window !== "undefined" && window.innerWidth < 1200) {
              setHideNav(true);
            } else {
              setCollapsed(true);
            }
          }}
          aria-label="Collapse navigation"
        >
          <MenuFoldOutlined />
        </button>
      )}

      <div className={styles.navSection}>
        {inProject ? (
          <>
            {!isCollapsed && (
              <div className={styles.navLabel}>{manifest.label} project</div>
            )}
            {manifest.nav.map((item) => {
              const isActive = active === item.key;
              const badge =
                item.key === "submissions" && findingsBadge > 0 ? findingsBadge : null;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={clsx(
                    styles.navItem,
                    isActive && styles.navItemActive,
                    item.accent && styles.navItemAccent,
                  )}
                  onClick={() =>
                    go(registryProjectPath(registry, projectId!, item.href))
                  }
                  title={item.label}
                >
                  {ICONS[item.key] ?? <AppstoreOutlined />}
                  {!isCollapsed && <span>{item.label}</span>}
                  {!isCollapsed && badge !== null && (
                    <span className={styles.badge}>{badge}</span>
                  )}
                </button>
              );
            })}
            <div className={styles.navDivider} />
          </>
        ) : (
          !isCollapsed && <div className={styles.navLabel}>Workspace</div>
        )}

        <button
          type="button"
          className={clsx(
            styles.navItem,
            pathname?.startsWith("/projects") && styles.navItemActive,
          )}
          onClick={() => go("/projects")}
          title="Projects"
        >
          <AppstoreOutlined />
          {!isCollapsed && <span>Projects</span>}
        </button>

        <button
          type="button"
          className={clsx(
            styles.navItem,
            pathname?.startsWith("/ledger") && styles.navItemActive,
          )}
          onClick={() => go("/ledger")}
          title="Ledger"
        >
          <CreditCardOutlined />
          {!isCollapsed && <span>Ledger</span>}
        </button>

        <button
          type="button"
          className={clsx(
            styles.navItem,
            pathname?.startsWith("/settings") && styles.navItemActive,
          )}
          onClick={() => go("/settings/registries")}
          title="Settings"
        >
          <SettingOutlined />
          {!isCollapsed && <span>Settings</span>}
        </button>
      </div>
    </aside>
  );
}
