/** Convert kg CO₂e to tonnes for display. */
export function kgToTonnes(kg: number | null | undefined): number {
  if (kg == null || Number.isNaN(Number(kg))) return 0;
  return Number(kg) / 1000;
}

export function formatTonnes(kg: number | null | undefined, decimals = 3): string {
  return `${kgToTonnes(kg).toFixed(decimals)} tCO₂e`;
}

export function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start && !end) return "—";
  const fmt = (d: string) =>
    new Date(d).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  if (start && end) return `${fmt(start)} to ${fmt(end)}`;
  return start ? fmt(start) : end ? fmt(end) : "—";
}

export function downloadCsv(filename: string, headers: string[], rows: string[][]): void {
  const escape = (cell: string) => {
    if (cell.includes(",") || cell.includes('"') || cell.includes("\n")) {
      return `"${cell.replace(/"/g, '""')}"`;
    }
    return cell;
  };
  const lines = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
