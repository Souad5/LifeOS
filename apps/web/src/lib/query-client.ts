import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

const SESSION_KEY = ["auth", "session"] as const;

/**
 * If any request comes back 401 the session has expired (or was revoked elsewhere), so refetch the
 * session state: the app then redirects to /login instead of showing a broken page.
 */
export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: (e, q) => onApiError(e, q.queryKey) }),
    mutationCache: new MutationCache({ onError: (e) => onApiError(e) }),
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        // Data under 30 seconds old is used as is when you move between pages; older data is shown at once and
        // refreshed in the background. It is kept in memory long enough to be remembered on this device.
        staleTime: 30_000,
        gcTime: 1000 * 60 * 60 * 24 * 7,
        // A 401 won't fix itself by retrying; everything else gets one retry.
        retry: (count, e) => !(e instanceof ApiError && e.status === 401) && count < 1,
      },
    },
  });

  function onApiError(e: unknown, key?: readonly unknown[]) {
    const isSessionQuery = key?.[0] === SESSION_KEY[0] && key?.[1] === SESSION_KEY[1];
    if (e instanceof ApiError && e.code === "UNAUTHENTICATED" && !isSessionQuery) {
      void client.invalidateQueries({ queryKey: SESSION_KEY });
    }
  }
  return client;
}
