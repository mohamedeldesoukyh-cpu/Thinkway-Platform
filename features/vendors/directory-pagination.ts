export function paginateCreatorDirectory<T extends { completeness_score?: number | null }>(
  creators: T[], completeness: "completed" | "incomplete" = "incomplete", requestedPage = 1, requestedSize = 10,
) {
  const pageSize = [10,25,50,100].includes(requestedSize) ? requestedSize : 10;
  const completedCount = creators.filter(v => (v.completeness_score ?? 0) >= 100).length;
  const summaryVendors = creators.filter(v => completeness === "completed"
    ? (v.completeness_score ?? 0) >= 100 : (v.completeness_score ?? 0) < 100);
  const total = summaryVendors.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), totalPages);
  return { vendors: summaryVendors.slice((page - 1) * pageSize, page * pageSize), summaryVendors,
    completedCount, incompleteCount: creators.length - completedCount, total, page, pageSize, totalPages };
}
