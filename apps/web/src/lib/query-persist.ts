import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import type { Persister } from "@tanstack/react-query-persist-client";
import type { Query, QueryClient } from "@tanstack/react-query";
import { setCsrfToken } from "./api";

/**
 * The app's data is remembered on this device, so opening it (or coming back after a deploy) shows your last data
 * straight away instead of a loading screen, and fresh data replaces it a moment later.
 *
 * It is cleared on sign-out and sign-in. Bump CACHE_VERSION if the shape of any API response changes, so old
 * remembered data is thrown away instead of confusing the new code.
 */
const CACHE_VERSION = "1";
const STORAGE_KEY = "sklife-cache";
export const CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 7; // a week

const noopPersister: Persister = {
  persistClient: () => undefined,
  restoreClient: () => undefined,
  removeClient: () => undefined,
};

function makePersister(): Persister {
  try {
    const storage = window.localStorage;
    storage.getItem(STORAGE_KEY); // throws when storage is blocked
    return createSyncStoragePersister({ storage, key: STORAGE_KEY, throttleTime: 1000 });
  } catch {
    return noopPersister; // private mode or blocked storage: the app just works without the speed-up
  }
}

export const persister = makePersister();

export const persistOptions = {
  persister,
  maxAge: CACHE_MAX_AGE,
  buster: CACHE_VERSION,
  dehydrateOptions: {
    shouldDehydrateQuery: (q: Query) => q.state.status === "success",
  },
};

/** After the remembered data is loaded: restore the CSRF token that goes with the remembered session. */
export function onCacheRestored(qc: QueryClient) {
  const s = qc.getQueryData<{ authenticated: boolean; csrfToken?: string }>(["auth", "session"]);
  if (s?.authenticated && s.csrfToken) setCsrfToken(s.csrfToken);
}

/** Forget everything remembered on this device (called on sign-out). */
export function forgetCachedData() {
  void persister.removeClient();
}
