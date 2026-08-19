export function formatDate(date) {
  return date.toLocaleDateString("en-US", {
    month: "numeric",
    day: "numeric",
    year: "numeric",
  });
}
export function getReportDates() {
  const today = new Date();
  const oneMonthLater = new Date();
  oneMonthLater.setMonth(today.getMonth() + 1);

  return {
    reportDate: formatDate(today),
    reportingPeriod: `${formatDate(today)} – ${formatDate(oneMonthLater)}`,
  };
}
