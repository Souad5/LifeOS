import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/shared/app-shell";
import { EmptyState } from "@/components/shared/page";
import { AuthProvider, FullPageError, FullPageLoading, useSessionState } from "@/features/auth/auth-context";
import { LoginPage, SetupPage } from "@/features/auth/auth-pages";
import { ProjectsPage } from "@/features/planning/projects-page";
import { TasksPage } from "@/features/planning/tasks-page";
import { SettingsPage } from "@/features/settings/settings-page";

export function App() {
  const session = useSessionState();
  if (session.isPending) return <FullPageLoading />;
  if (session.isError) return <FullPageError error={session.error} retry={() => session.refetch()} />;
  const s = session.data;
  if (!s.authenticated) return s.setupRequired ? <SetupPage /> : <LoginPage />;

  return (
    <AuthProvider state={s}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/tasks" replace />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route
            path="*"
            element={<EmptyState title="Page not found" description="That page doesn't exist." />}
          />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
