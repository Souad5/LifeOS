import { Navigate, Route, Routes, useLocation, type Location } from "react-router-dom";
import type { AuthSessionState } from "@lifeos/shared";
import { AppShell } from "@/components/shared/app-shell";
import { ErrorBoundary } from "@/components/shared/error-boundary";
import { NAV_ITEMS } from "@/components/shared/nav";
import { AuthProvider } from "@/features/auth/auth-context";
import { ComingSoonPage } from "@/features/errors/coming-soon";
import { NotFoundPage } from "@/features/errors/error-pages";
import { lazyNamed } from "@/lib/lazy";

// Each page is its own chunk, fetched when you first open it (the sign-in page never pays for any of them).
const DashboardPage = lazyNamed(() => import("@/features/dashboard/dashboard-page"), "DashboardPage");
const TasksPage = lazyNamed(() => import("@/features/planning/tasks-page"), "TasksPage");
const ProjectsPage = lazyNamed(() => import("@/features/planning/projects-page"), "ProjectsPage");
const CalendarPage = lazyNamed(() => import("@/features/calendar/calendar-page"), "CalendarPage");
const GoalsPage = lazyNamed(() => import("@/features/goals/goals-page"), "GoalsPage");
const HabitsPage = lazyNamed(() => import("@/features/habits/habits-page"), "HabitsPage");
const SettingsPage = lazyNamed(() => import("@/features/settings/settings-page"), "SettingsPage");
const FinanceLayout = lazyNamed(() => import("@/features/finance/finance-layout"), "FinanceLayout");
const OverviewPage = lazyNamed(() => import("@/features/finance/overview-page"), "OverviewPage");
const TransactionsPage = lazyNamed(() => import("@/features/finance/transactions-page"), "TransactionsPage");
const AccountsPage = lazyNamed(() => import("@/features/finance/accounts-page"), "AccountsPage");
const ReportsPage = lazyNamed(() => import("@/features/reports/reports-page"), "ReportsPage");
const RecurringPage = lazyNamed(() => import("@/features/finance/recurring-page"), "RecurringPage");
const BudgetsPage = lazyNamed(() => import("@/features/finance/budgets-page"), "BudgetsPage");
const DebtsPage = lazyNamed(() => import("@/features/finance/debts-page"), "DebtsPage");
const SavingsPage = lazyNamed(() => import("@/features/finance/savings-page"), "SavingsPage");

/** Where to go once signed in: the page the visitor originally asked for, else the dashboard. */
function AfterSignIn() {
  const from = (useLocation().state as { from?: Location } | null)?.from;
  const to =
    from && from.pathname !== "/login" && from.pathname !== "/setup" ? from : { pathname: "/dashboard" };
  return <Navigate to={to} replace />;
}

/** Everything behind the sign-in. Loaded as one chunk after a successful session check. */
export default function AuthedApp({ state }: { state: Extract<AuthSessionState, { authenticated: true }> }) {
  const location = useLocation();
  return (
    <AuthProvider state={state}>
      <ErrorBoundary resetKey={location.pathname}>
        <Routes>
          <Route path="login" element={<AfterSignIn />} />
          <Route path="setup" element={<AfterSignIn />} />
          <Route element={<AppShell />}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            {NAV_ITEMS.filter((i) => i.soon).map((i) => (
              <Route key={i.to} path={i.to.slice(1)} element={<ComingSoonPage item={i} />} />
            ))}
            <Route path="tasks" element={<TasksPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="finance" element={<FinanceLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="transactions" element={<TransactionsPage />} />
              <Route path="accounts" element={<AccountsPage />} />
              <Route path="recurring" element={<RecurringPage />} />
              <Route path="budgets" element={<BudgetsPage />} />
              <Route path="debts" element={<DebtsPage />} />
              <Route path="savings" element={<SavingsPage />} />
            </Route>
            <Route path="goals" element={<GoalsPage />} />
            <Route path="habits" element={<HabitsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings/*" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </ErrorBoundary>
    </AuthProvider>
  );
}
