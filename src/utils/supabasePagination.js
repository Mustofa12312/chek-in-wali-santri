/**
 * Helper to fetch all rows beyond PostgREST's default 1000-row cap cleanly.
 */
export async function fetchAllPages(buildQuery, pageSize = 1000, maxPages = 100) {
  const all = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery().range(from, to);
    if (error) throw error;
    const chunk = data || [];
    all.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return all;
}
