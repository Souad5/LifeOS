import { Navigate, Route, Routes, useLocation, type Location } from "react-router-dom";
import { AppShell } from "@/components/shared/app-shell";
import { ErrorBoundary } from "@/components/shared/error-boundary";
import { AuthProvider, FullPageError, FullPageLoading, useSessionState } from "@/features/auth/auth-context";
import { LoginPage, SetupPage } from "@/features/auth/auth-pages";
import { NotFoundPage } from "@/features/errors/error-pages";
import { HabitsPage } from "@/features/habits/habits-page";
import { ProjectsPage } from "@/features/planning/projects-page";
import { TasksPage } from "@/features/planning/tasks-page";
import { SettingsPage } from "@/features/settings/settings-page";

/** Where to go once signed in: the page the visitor originally asked for, else Tasks. */
function AfterSignIn() {
  const from = (useLocation().state as { from?: Location } | null)?.from;
  const to = from && from.pathname !== "/login" && from.pathname !== "/setup" ? from : { pathname: "/tasks" };
  return <Navigate to={to} replace />;
}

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
          <Route path="*" element={<ToLogin to={open} />} />
        </Routes>
      </ErrorBoundary>
    );
  }

  return (
    <AuthProvider state={s}>
      <ErrorBoundary resetKey={location.pathname}>
        <Routes>
          <Route path="login" element={<AfterSignIn />} />
          <Route path="setup" element={<AfterSignIn />} />
          <Route element={<AppShell />}>
            <Route index element={<Navigate to="/tasks" replace />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="habits" element={<HabitsPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </ErrorBoundary>
    </AuthProvider>
  );
}
