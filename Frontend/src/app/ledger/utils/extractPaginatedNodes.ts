import type { IsometricPageInfo } from "@/app/services/api/isometricTypes";

export function extractPaginatedNodes<T>(payload: unknown): {
  nodes: T[];
  pageInfo?: IsometricPageInfo;
  totalCount?: number;
} {
  const root = (payload || {}) as {
    data?: { nodes?: T[]; page_info?: IsometricPageInfo; total_count?: number };
    nodes?: T[];
    page_info?: IsometricPageInfo;
    total_count?: number;
  };
  const list = root.data?.nodes != null ? root.data : root;
  return {
    nodes: list.nodes ?? root.data?.nodes ?? [],
    pageInfo: list.page_info ?? root.data?.page_info,
    totalCount: list.total_count ?? root.data?.total_count,
  };
}
