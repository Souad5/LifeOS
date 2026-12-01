import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation, type Location } from "react-router-dom";
import type { AuthSessionState } from "@lifeos/shared";
import { AppShell } from "@/components/shared/app-shell";
import { ErrorBoundary } from "@/components/shared/error-boundary";
import { NAV_ITEMS } from "@/components/shared/nav";
import { AuthProvider } from "@/features/auth/auth-context";
import { ComingSoonPage } from "@/features/errors/coming-soon";
import { NotFoundPage } from "@/features/errors/error-pages";
import { lazyNamed } from "@/lib/lazy";
import { whenIdle } from "@/lib/warm-up";

// Each page is its own chunk, fetched when you first open it (the sign-in page never pays for any of them).
const loadDashboardPage = () => import("@/features/dashboard/dashboard-page");
const DashboardPage = lazyNamed(loadDashboardPage, "DashboardPage");
const loadTasksPage = () => import("@/features/planning/tasks-page");
const TasksPage = lazyNamed(loadTasksPage, "TasksPage");
const loadProjectsPage = () => import("@/features/planning/projects-page");
const ProjectsPage = lazyNamed(loadProjectsPage, "ProjectsPage");
const loadCalendarPage = () => import("@/features/calendar/calendar-page");
const CalendarPage = lazyNamed(loadCalendarPage, "CalendarPage");
const loadGoalsPage = () => import("@/features/goals/goals-page");
const GoalsPage = lazyNamed(loadGoalsPage, "GoalsPage");
const loadHabitsPage = () => import("@/features/habits/habits-page");
const HabitsPage = lazyNamed(loadHabitsPage, "HabitsPage");
const loadTravelPage = () => import("@/features/travel/travel-page");
const TravelPage = lazyNamed(loadTravelPage, "TravelPage");
const loadOfficePage = () => import("@/features/office/office-page");
const OfficePage = lazyNamed(loadOfficePage, "OfficePage");
const loadSettingsPage = () => import("@/features/settings/settings-page");
const SettingsPage = lazyNamed(loadSettingsPage, "SettingsPage");
const loadFinanceLayout = () => import("@/features/finance/finance-layout");
const FinanceLayout = lazyNamed(loadFinanceLayout, "FinanceLayout");
const loadOverviewPage = () => import("@/features/finance/overview-page");
const OverviewPage = lazyNamed(loadOverviewPage, "OverviewPage");
const loadTransactionsPage = () => import("@/features/finance/transactions-page");
const TransactionsPage = lazyNamed(loadTransactionsPage, "TransactionsPage");
const loadAccountsPage = () => import("@/features/finance/accounts-page");
const AccountsPage = lazyNamed(loadAccountsPage, "AccountsPage");
const loadReportsPage = () => import("@/features/reports/reports-page");
const ReportsPage = lazyNamed(loadReportsPage, "ReportsPage");
const loadRecurringPage = () => import("@/features/finance/recurring-page");
const RecurringPage = lazyNamed(loadRecurringPage, "RecurringPage");
const loadBudgetsPage = () => import("@/features/finance/budgets-page");
const BudgetsPage = lazyNamed(loadBudgetsPage, "BudgetsPage");
const loadDebtsPage = () => import("@/features/finance/debts-page");
const DebtsPage = lazyNamed(loadDebtsPage, "DebtsPage");
const loadSavingsPage = () => import("@/features/finance/savings-page");
const SavingsPage = lazyNamed(loadSavingsPage, "SavingsPage");

/**
 * Page code is fetched on first visit. Once the app is up and the browser is idle, fetch the rest in the background,
 * so moving to any page is instant. (Reports, the heaviest, is left until you open it.)
 */
const PRELOAD = [
  loadDashboardPage,
  loadTasksPage,
  loadProjectsPage,
  loadCalendarPage,
  loadGoalsPage,
  loadHabitsPage,
  loadSettingsPage,
  loadOverviewPage,
  loadTransactionsPage,
  loadAccountsPage,
  loadRecurringPage,
  loadBudgetsPage,
  loadDebtsPage,
  loadSavingsPage,
];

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
  useEffect(() => whenIdle(() => PRELOAD.forEach((load) => void load().catch(() => undefined))), []);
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
              {/* Finance opens on Transactions; the summary lives at /finance/overview. */}
              <Route index element={<Navigate to="transactions" replace />} />
              <Route path="overview" element={<OverviewPage />} />
              <Route path="transactions" element={<TransactionsPage />} />
              <Route path="accounts" element={<AccountsPage />} />
              <Route path="recurring" element={<RecurringPage />} />
              <Route path="budgets" element={<BudgetsPage />} />
              <Route path="debts" element={<DebtsPage />} />
              <Route path="savings" element={<SavingsPage />} />
            </Route>
            <Route path="goals" element={<GoalsPage />} />
            <Route path="habits" element={<HabitsPage />} />
            <Route path="attendance" element={<OfficePage />} />
            <Route path="travel" element={<TravelPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings/*" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </ErrorBoundary>
    </AuthProvider>
  );
}
