import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ErrorBoundary } from "@/components/shared/error-boundary";
import { FullPageError, FullPageLoading, useSessionState } from "@/features/auth/auth-context";
import { ForgotPasswordPage, LoginPage, SetupPage } from "@/features/auth/auth-pages";

// The signed-in app is a separate chunk: visitors on the sign-in page never download it.
const AuthedApp = lazy(() => import("./authed-app"));

function ToLogin({ to }: { to: "/login" | "/setup" }) {
  const location = useLocation();
  return <Navigate to={to} replace state={{ from: location }} />;
}

export function App() {
  const session = useSessionState();
  const location = useLocation();
  if (session.isPending) return <FullPageLoading />;
  if (session.isError) return <FullPageError error={session.error} retry={() => session.refetch()} />;
  const s = session.data;

  if (!s.authenticated) {
    // Signed out: only the sign-in (or first-run setup) page exists. Everything else redirects there.
    const open = s.setupRequired ? "/setup" : "/login";
    return (
      <ErrorBoundary resetKey={location.pathname}>
        <Routes>
          <Route path={open} element={s.setupRequired ? <SetupPage /> : <LoginPage />} />
          {!s.setupRequired && <Route path="/forgot-password" element={<ForgotPasswordPage />} />}
          <Route path="*" element={<ToLogin to={open} />} />
        </Routes>
      </ErrorBoundary>
    );
  }

  return (
    <Suspense fallback={<FullPageLoading />}>
      <AuthedApp state={s} />
    </Suspense>
  );
}
