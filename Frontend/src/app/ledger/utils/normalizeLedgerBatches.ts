import { parseCreditQuantity } from "@/app/utils/creditUnits";
import { normalizeIsometricBatchStatus } from "@/app/services/api/isometricTypes";
import type { NormalizedCreditBatch, RegistryCode } from "../types/normalizedCredit";

type RawBatch = {
  id?: string;
  serial_number?: string;
  status?: string;
  size?: { credit_kgs?: number; credits?: number };
  project_id?: string;
  sequestered_on?: string;
  issued_at?: string;
  owner?: { name?: string };
};

type BatchListPayload = {
  data?: {
    nodes?: RawBatch[];
    total_count?: number;
    page_info?: {
      has_next_page?: boolean;
      end_cursor?: string;
    };
  };
  nodes?: RawBatch[];
  total_count?: number;
  page_info?: {
    has_next_page?: boolean;
    end_cursor?: string;
  };
};

export interface NormalizedBatchPage {
  batches: NormalizedCreditBatch[];
  totalCount?: number;
  hasNextPage: boolean;
  endCursor?: string;
}

function mapBatch(registry: RegistryCode, raw: RawBatch): NormalizedCreditBatch | null {
  if (!raw?.id) return null;
  const creditKgs = parseCreditQuantity(raw.size || {});
  return {
    registry,
    id: raw.id,
    serialNumber: raw.serial_number,
    status: normalizeIsometricBatchStatus(raw.status),
    creditKgs,
    registryProjectId: raw.project_id,
    vintage: raw.sequestered_on || raw.issued_at,
  };
}

/** Map GET /api/ledger/:registry/batches envelope → paginated normalized batches */
export function normalizeLedgerBatchPage(
  registry: RegistryCode,
  payload: unknown,
): NormalizedBatchPage {
  const root = (payload || {}) as BatchListPayload;
  const listRoot = root.data?.nodes ? root.data : root;
  const nodes = listRoot.nodes ?? root.data?.nodes ?? [];
  const pageInfo = listRoot.page_info ?? root.data?.page_info;

  const batches = nodes
    .map((node) => mapBatch(registry, node))
    .filter((batch): batch is NormalizedCreditBatch => batch !== null);

  return {
    batches,
    totalCount: listRoot.total_count ?? root.data?.total_count,
    hasNextPage: !!pageInfo?.has_next_page,
    endCursor: pageInfo?.end_cursor,
  };
}

export function filterBatchesByStatus(
  batches: NormalizedCreditBatch[],
  status: string,
): NormalizedCreditBatch[] {
  if (!status || status === "ALL") return batches;
  return batches.filter((b) => String(b.status).toUpperCase() === status);
}
