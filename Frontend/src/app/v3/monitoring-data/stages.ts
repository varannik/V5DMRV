import type { BatchStatus, MonitoringBatch } from "@/app/services/api/monitoringBatchAPI";
import type { PipelineNode } from "./components/BatchPipeline";

export type PipelineStage = "upload" | "map" | "validate" | "review" | "apply";

export const STAGE_ORDER: PipelineStage[] = ["upload", "map", "validate", "review", "apply"];

export const STAGE_LABELS: Record<PipelineStage, string> = {
  upload: "Upload",
  map: "Map columns",
  validate: "Validate",
  review: "Review totals",
  apply: "Apply to entry",
};

/** The furthest stage a batch has reached, which is where the user resumes. */
export function stageFromStatus(status: BatchStatus | undefined): PipelineStage {
  switch (status) {
    case "mapped":
      return "validate";
    case "validating":
      return "validate";
    case "validated":
      return "review";
    case "applied":
      return "apply";
    case "failed":
    case "uploaded":
    default:
      return "map";
  }
}

/** Stages at or before the batch's current position are open for review. */
export function isStageReachable(stage: PipelineStage, batch: MonitoringBatch | null): boolean {
  if (!batch) return stage === "upload";
  const current = stageFromStatus(batch.status);
  return STAGE_ORDER.indexOf(stage) <= STAGE_ORDER.indexOf(current);
}

function compactNumber(n: number | null | undefined): string | null {
  if (n === null || n === undefined) return null;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

export function buildPipelineNodes({
  batch,
  activeStage,
  violationCount,
  aggregateCount,
  datapointCount,
  dqRunning,
  gatePassed,
}: {
  batch: MonitoringBatch | null;
  activeStage: PipelineStage;
  violationCount?: number | null;
  aggregateCount?: number | null;
  datapointCount?: number | null;
  dqRunning?: boolean;
  gatePassed?: boolean | null;
}): PipelineNode[] {
  const current = batch ? stageFromStatus(batch.status) : "upload";
  const currentIdx = STAGE_ORDER.indexOf(current);

  return STAGE_ORDER.map((stage) => {
    const idx = STAGE_ORDER.indexOf(stage);
    let state: PipelineNode["state"] = "todo";

    if (idx <= currentIdx && batch) state = "done";
    if (stage === activeStage) state = "active";

    // Validation outcome overrides position: a failed gate stays visibly blocked
    // even after the user moves on to look at other stages.
    if (stage === "validate") {
      if (dqRunning) state = "running";
      else if (gatePassed === false) state = "blocked";
      else if (gatePassed === true && stage !== activeStage) state = "done";
    }
    if (stage === "apply" && batch?.status === "applied") state = "done";
    if (batch?.status === "failed" && stage === activeStage) state = "blocked";

    let count: string | null = null;
    switch (stage) {
      case "upload":
        count = batch ? `${compactNumber(batch.rowCount)} rows` : null;
        break;
      case "map":
        count = batch?.mappingRules?.length
          ? `${batch.mappingRules.length} mapped`
          : null;
        break;
      case "validate":
        count =
          violationCount === null || violationCount === undefined
            ? null
            : `${violationCount} issue${violationCount === 1 ? "" : "s"}`;
        break;
      case "review":
        count = aggregateCount ? `${aggregateCount} inputs` : null;
        break;
      case "apply":
        count = datapointCount ? `${datapointCount} datapoints` : null;
        break;
      default:
        count = null;
    }

    return { stage, label: STAGE_LABELS[stage], state, count };
  });
}
