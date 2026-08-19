/** Relay-style cursor pagination (default page size 50 per T1). */
export const DEFAULT_PAGE_SIZE = 50;

export function encodeCursor(index) {
  return Buffer.from(`cursor_${index}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor) {
  if (!cursor) return -1;
  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
    const match = /^cursor_(\d+)$/.exec(decoded);
    return match ? parseInt(match[1], 10) : -1;
  } catch {
    return -1;
  }
}

/**
 * Paginate a stable-sorted array with Relay first/after/last/before params.
 * @param {Array} items - pre-filtered list
 * @param {object} params - { first, after, last, before }
 * @param {(item: unknown) => string} [sortKey] - stable sort key (default: id)
 */
export function paginate(items, params = {}, sortKey = (item) => item.id) {
  const sorted = [...items].sort((a, b) => String(sortKey(a)).localeCompare(String(sortKey(b))));
  const total = sorted.length;

  if (params.last != null || params.before != null) {
    const last = params.last != null ? parseInt(params.last, 10) : DEFAULT_PAGE_SIZE;
    let endIdx = params.before ? decodeCursor(params.before) : total;
    if (endIdx < 0) endIdx = total;
    const startIdx = Math.max(0, endIdx - last);
    const nodes = sorted.slice(startIdx, endIdx);
    return buildPage(nodes, total, startIdx, endIdx - 1);
  }

  const first = params.first != null ? parseInt(params.first, 10) : DEFAULT_PAGE_SIZE;
  let startIdx = 0;
  if (params.after) {
    const afterIdx = decodeCursor(params.after);
    startIdx = afterIdx >= 0 ? afterIdx + 1 : 0;
  }
  const endIdx = Math.min(startIdx + first, total);
  const nodes = sorted.slice(startIdx, endIdx);
  return buildPage(nodes, total, startIdx, endIdx - 1);
}

function buildPage(nodes, totalCount, startIdx, endIdx) {
  const hasNodes = nodes.length > 0;
  return {
    nodes,
    total_count: totalCount,
    page_info: {
      has_previous_page: startIdx > 0,
      has_next_page: endIdx < totalCount - 1,
      start_cursor: hasNodes ? encodeCursor(startIdx) : undefined,
      end_cursor: hasNodes ? encodeCursor(endIdx) : undefined,
    },
  };
}
