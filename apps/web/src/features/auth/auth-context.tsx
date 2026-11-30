import type { AuthSessionState, AuthUser, Preferences } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/shared/page";
import { api, setCsrfToken } from "@/lib/api";
import { forgetCachedData } from "@/lib/query-persist";

export const SESSION_KEY = ["auth", "session"] as const;

interface AuthValue {
  user: AuthUser | null;
  preferences: Preferences | null;
  logout: () => void;
  loggingOut: boolean;
}
const AuthContext = createContext<AuthValue | null>(null);
export const useAuth = () => {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth must be used inside <AuthGate>");
  return v;
};

/** Like useAuth, but returns null outside <AuthProvider> (e.g. in isolated component tests). */
export const useAuthOptional = () => useContext(AuthContext);

export const useSessionState = () =>
  useQuery({
    queryKey: SESSION_KEY,
    queryFn: async () => {
      const s = await api<AuthSessionState>("/auth/session");
      setCsrfToken(s.authenticated ? s.csrfToken : null);
      return s;
    },
    staleTime: 60_000,
    retry: false,
  });

export const isDarkTheme = (theme: Preferences["theme"] | undefined) =>
  theme === "DARK" || (theme === "SYSTEM" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches);

/** Puts the theme on <html> right now. Called both when the session loads and the instant the toggle is pressed. */
export function applyTheme(theme: Preferences["theme"] | undefined) {
  document.documentElement.dataset.theme = isDarkTheme(theme) ? "dark" : "light";
}

export function AuthProvider({
  children,
  state,
}: {
  children: ReactNode;
  state: Extract<AuthSessionState, { authenticated: true }>;
}) {
  const qc = useQueryClient();
  const out = useMutation({
    // The server call is best effort: the screen signs out at once, so a slow or dropped mobile connection
    // can never leave the menu stuck. The server call has a short deadline and its result is not awaited.
    mutationFn: () => api("/auth/logout", { method: "POST", timeoutMs: 10000 }),
    onMutate: () => {
      setCsrfToken(null);
      forgetCachedData();
      // Drop everything private, but keep the session query itself: the app is watching it, and deleting
      // it (qc.clear()) would leave the signed-in screens showing with nothing telling them to leave.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
      const signedOut: AuthSessionState = { authenticated: false, setupRequired: false };
      qc.setQueryData(SESSION_KEY, signedOut);
    },
    // Errors are ignored on purpose: the user is already signed out on this device.
    onError: () => undefined,
  });
  useEffect(() => applyTheme(state.preferences.theme), [state.preferences.theme]);
  return (
    <AuthContext.Provider
      value={{
        user: state.user,
        preferences: state.preferences,
        logout: () => out.mutate(),
        loggingOut: out.isPending,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function FullPageLoading() {
  return (
    <div className="mx-auto mt-24 w-full max-w-sm space-y-3 px-4" role="status" aria-label="Loading">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-10" />
      <Skeleton className="h-10" />
    </div>
  );
}

export function FullPageError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto mt-24 w-full max-w-sm px-4">
      <ErrorState error={error} onRetry={retry} />
    </div>
  );
}
