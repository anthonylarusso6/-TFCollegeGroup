// Supabase sends at most 1000 rows per request. pr_log is past that, so read
// it page by page. `make` builds a fresh query each time (select/filters/order).
export async function fetchAll(make, page = 1000) {
  const out = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await make().range(from, from + page - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < page) break;
    if (from > 200000) break; // safety stop
  }
  return out;
}
