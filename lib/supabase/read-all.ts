// Supabase limits a single response to 1,000 rows. Use a stable id order and
// smaller pages so analytics cannot silently stop at that limit.
export async function readAll<T>(query: {
  range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>;
}) {
  const data: T[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const page = await query.range(offset, offset + pageSize - 1);
    if (page.error) throw page.error;
    data.push(...(page.data ?? []));
    if (!page.data || page.data.length < pageSize) return { data, error: null };
  }
}
