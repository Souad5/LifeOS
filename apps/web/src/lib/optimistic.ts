import type { MutationKey, QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Optimistic updates: show the result of a click right away, then let the server confirm it.
 *
 * `applyOptimistic` changes every cached query under `key` immediately and returns a function that puts the old
 * data back. Return it from `onMutate`, call it from `onError`, and call `settle` from `onSettled`.
 */
export async function applyOptimistic(qc: QueryClient, key: QueryKey, update: (data: unknown) => unknown) {
  // A refetch already in flight would overwrite the change with the old server state.
  await qc.cancelQueries({ queryKey: key });
  const before = qc.getQueriesData({ queryKey: key });
  qc.setQueriesData({ queryKey: key }, (old: unknown) => (old === undefined ? old : update(old)));
  return () => {
    for (const [k, data] of before) qc.setQueryData(k, data);
  };
}

/**
 * Refetch from the server once the last pending mutation of this kind has finished. Doing it after every click
 * in a quick run of taps would flash the screen back to older server data between them.
 */
export function settle(qc: QueryClient, mutationKey: MutationKey, refetchKey: QueryKey) {
  // The mutation that is settling still counts as pending, hence "<= 1".
  if (qc.isMutating({ mutationKey }) <= 1) void qc.invalidateQueries({ queryKey: refetchKey });
}

/**
 * Apply a change to a cached list wherever it lives: a plain array, an object with `items`, or an infinite
 * query's `pages` of `items`. Anything else is returned untouched.
 */
export function mapList<T>(data: unknown, fn: (items: T[]) => T[]): unknown {
  if (Array.isArray(data)) return fn(data as T[]);
  if (data && typeof data === "object") {
    const d = data as { items?: unknown; pages?: unknown };
    if (Array.isArray(d.pages))
      return {
        ...d,
        pages: d.pages.map((p: { items?: unknown }) =>
          Array.isArray(p.items) ? { ...p, items: fn(p.items as T[]) } : p,
        ),
      };
    if (Array.isArray(d.items)) return { ...d, items: fn(d.items as T[]) };
  }
  return data;
}
