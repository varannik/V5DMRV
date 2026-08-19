import type { V3Tab } from "../../types/v3";
import { V3_TAB_TO_NAV, projectPath } from "@/app/shell/types";

export interface FixInLink {
  label: string;
  href: string;
  external?: boolean;
}

export function getFixInLink(
  relatedTaskKey: string | null | undefined,
  isometricProjectId: string,
  localProjectId?: string | null,
): FixInLink | null {
  const surfaceFor = (tab: V3Tab) => {
    if (localProjectId) {
      return projectPath(localProjectId, V3_TAB_TO_NAV[tab] || "overview");
    }
    const project = encodeURIComponent(isometricProjectId);
    return `/v3?tab=${tab}&registry=isometric&project=${project}`;
  };

  switch (relatedTaskKey) {
    case "lca":
      return { label: "Quantification", href: surfaceFor("lca") };
    case "project_emissions":
      return { label: "Emissions", href: surfaceFor("project-emissions") };
    case "ghg_statement":
      return { label: "Statements", href: surfaceFor("ghg-statements") };
    case "data_ingestion":
      return { label: "Monitoring", href: surfaceFor("ghg-entries") };
    case "documents":
      return {
        label: "Evidence",
        href: localProjectId
          ? projectPath(localProjectId, "evidence")
          : surfaceFor("ghg-entries"),
      };
    case "feedstock":
      return {
        label: "Quantification",
        href: localProjectId
          ? projectPath(localProjectId, "quantification")
          : surfaceFor("lca"),
      };
    case "compliance":
      return {
        label: "Pre-flight",
        href: localProjectId
          ? projectPath(localProjectId, "preflight")
          : `${surfaceFor("submissions")}#precheck`,
      };
    case "vvb_engagement":
      return {
        label: "Submissions",
        href: localProjectId
          ? projectPath(localProjectId, "submissions")
          : surfaceFor("submissions"),
      };
    default:
      return null;
  }
}

export function fixInLabel(relatedTaskKey: string | null | undefined): string {
  return getFixInLink(relatedTaskKey, "")?.label || "Submissions";
}
