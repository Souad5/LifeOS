/**
 * Cursor pagination over a list ordered by a stable total order that ends in `id`.
 * `find` must apply the caller's own ownership filter; the cursor is just a row id.
 */
export async function paginate<T extends { id: string }>(
  find: (page: { take: number; skip?: number; cursor?: { id: string } }) => Promise<T[]>,
  limit: number,
  cursor?: string,
): Promise<{ items: T[]; nextCursor: string | null }> {
  const rows = await find({ take: limit + 1, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}) });
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? items[items.length - 1]!.id : null };
}
