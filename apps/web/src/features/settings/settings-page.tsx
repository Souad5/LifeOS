import { zodResolver } from "@hookform/resolvers/zod";
import {
  changePasswordSchema,
  DATE_FORMATS,
  preferencesSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type Preferences,
  type SessionInfo,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { Navigate, NavLink, Route, Routes } from "react-router-dom";
import { cn } from "@/lib/cn";
import { z } from "zod";
import { ErrorState, PageHeader } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SelectField } from "@/components/ui/select-field";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input, PasswordInput } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { SESSION_KEY, useAuth } from "@/features/auth/auth-context";
import { api, ApiError, applyFieldErrors, setCsrfToken } from "@/lib/api";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="panel grid grid-cols-1 gap-x-10 gap-y-4 p-5 sm:p-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** Honest save feedback: shows success only after the server confirmed the write. */
function SaveStatus({ saved, error }: { saved: boolean; error: unknown }) {
  if (error)
    return <Alert tone="error">{error instanceof ApiError ? error.message : "Could not save."}</Alert>;
  if (saved) return <Alert tone="success">Saved.</Alert>;
  return null;
}

function ProfileForm() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const schema = updateProfileSchema.extend({
    displayName: z.string().trim().min(1, "Enter a name").max(80),
  });
  const form = useForm<{ displayName: string }>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: { displayName: user?.displayName ?? "" },
  });
  const m = useMutation({
    mutationFn: (v: { displayName: string }) => api("/settings/profile", { method: "PATCH", body: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
    onError: (e) => applyFieldErrors(e, form.setError),
  });
  return (
    <Section title="Profile">
      <form noValidate className="max-w-sm space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
        <Field label="Display name" error={form.formState.errors.displayName?.message}>
          {(p) => (
            <Input autoComplete="name" placeholder="Your name" {...p} {...form.register("displayName")} />
          )}
        </Field>
        <Field label="Email" hint="Your sign-in email can't be changed yet.">
          {(p) => <Input {...p} value={user?.email ?? ""} readOnly disabled />}
        </Field>
        <SaveStatus
          saved={m.isSuccess && !form.formState.isDirty}
          error={m.error && !(m.error instanceof ApiError && m.error.fields) ? m.error : null}
        />
        <Button variant="raised" type="submit" loading={m.isPending}>
          Save profile
        </Button>
      </form>
    </Section>
  );
}

function PreferencesForm({ prefs }: { prefs: Preferences }) {
  const qc = useQueryClient();
  const zones = useMemo(() => {
    const list =
      (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ??
      [];
    return list.includes(prefs.timezone) ? list : [prefs.timezone, ...list];
  }, [prefs.timezone]);
  const form = useForm<Preferences>({ resolver: zodResolver(preferencesSchema), values: prefs });
  const m = useMutation({
    mutationFn: (v: Preferences) => api<Preferences>("/settings", { method: "PATCH", body: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
    onError: (e) => applyFieldErrors(e, form.setError),
  });
  const { errors } = form.formState;
  return (
    <Section
      title="Appearance and regional"
      description="Time zone and formats apply to dates, calendars, reminders and reports."
    >
      <form
        noValidate
        className="grid max-w-2xl gap-4 sm:grid-cols-2"
        onSubmit={form.handleSubmit((v) => m.mutate(v))}
      >
        <Field label="Theme" error={errors.theme?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="theme"
              render={({ field }) => (
                <SelectField
                  {...p}
                  value={String(field.value ?? "")}
                  onValueChange={(v) => field.onChange(v)}
                  options={[
                    { value: "LIGHT", label: "Light" },
                    { value: "DARK", label: "Dark" },
                    { value: "SYSTEM", label: "Match system" },
                  ]}
                />
              )}
            />
          )}
        </Field>
        <Field label="Time zone" error={errors.timezone?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="timezone"
              render={({ field }) => (
                <SelectField
                  {...p}
                  value={String(field.value ?? "")}
                  onValueChange={(v) => field.onChange(v)}
                  options={zones.map((z) => ({ value: z, label: z }))}
                />
              )}
            />
          )}
        </Field>
        <Field label="Date format" error={errors.dateFormat?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="dateFormat"
              render={({ field }) => (
                <SelectField
                  {...p}
                  value={String(field.value ?? "")}
                  onValueChange={(v) => field.onChange(v)}
                  options={DATE_FORMATS.map((f) => ({ value: f, label: f }))}
                />
              )}
            />
          )}
        </Field>
        <Field label="Time format" error={errors.timeFormat?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="timeFormat"
              render={({ field }) => (
                <SelectField
                  {...p}
                  value={String(field.value ?? "")}
                  onValueChange={(v) => field.onChange(v)}
                  options={[
                    { value: "H12", label: "12-hour" },
                    { value: "H24", label: "24-hour" },
                  ]}
                />
              )}
            />
          )}
        </Field>
        <Field label="Week starts on" error={errors.weekStartsOn?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="weekStartsOn"
              render={({ field }) => (
                <SelectField
                  {...p}
                  value={String(field.value ?? "")}
                  onValueChange={(v) => field.onChange(Number(v))}
                  options={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
                    (d, i) => ({ value: String(i), label: d }),
                  )}
                />
              )}
            />
          )}
        </Field>
        <fieldset className="space-y-2 sm:col-span-2">
          <legend className="text-sm font-medium">Weekend days</legend>
          <p className="text-xs text-muted-foreground">
            Shown shaded on the calendar. Bangladesh weekend is Friday and Saturday.
          </p>
          <Controller
            control={form.control}
            name="weekendDays"
            render={({ field }) => (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
                  <div key={d} className="flex min-h-11 items-center gap-1.5 md:min-h-0">
                    <Checkbox
                      id={`weekend-${i}`}
                      checked={field.value.includes(i)}
                      onCheckedChange={(c) =>
                        field.onChange(
                          c === true ? [...field.value, i].sort() : field.value.filter((x) => x !== i),
                        )
                      }
                    />
                    <Label htmlFor={`weekend-${i}`} className="font-normal">
                      {d}
                    </Label>
                  </div>
                ))}
              </div>
            )}
          />
          {errors.weekendDays?.message && (
            <p className="text-sm text-destructive">{errors.weekendDays.message}</p>
          )}
        </fieldset>
        <Field label="Currency" hint="Taka (৳). Other currencies aren't supported yet.">
          {(p) => <Input {...p} value="BDT (৳)" readOnly disabled />}
        </Field>
        <div className="space-y-3 sm:col-span-2">
          <SaveStatus
            saved={m.isSuccess && !form.formState.isDirty}
            error={m.error && !(m.error instanceof ApiError && m.error.fields) ? m.error : null}
          />
          <Button variant="raised" type="submit" loading={m.isPending}>
            Save settings
          </Button>
        </div>
      </form>
    </Section>
  );
}

function PasswordForm() {
  const qc = useQueryClient();
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    mode: "onChange",
    defaultValues: { currentPassword: "", newPassword: "" },
  });
  const m = useMutation({
    mutationFn: (v: ChangePasswordInput) => api("/auth/password", { method: "POST", body: v }),
    onSuccess: async () => {
      form.reset();
      setCsrfToken(null);
      // New session was issued server-side; refetch to pick up its CSRF token.
      await qc.invalidateQueries({ queryKey: SESSION_KEY });
      void qc.invalidateQueries({ queryKey: ["auth", "sessions"] });
    },
    onError: (e) => applyFieldErrors(e, form.setError),
  });
  const { errors } = form.formState;
  return (
    <Section title="Password" description="Changing your password signs out every other device.">
      <form noValidate className="max-w-sm space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
        <Field label="Current password" error={errors.currentPassword?.message}>
          {(p) => (
            <PasswordInput
              autoComplete="current-password"
              placeholder="Enter your current password"
              {...p}
              {...form.register("currentPassword")}
            />
          )}
        </Field>
        <Field label="New password" hint="At least 12 characters." error={errors.newPassword?.message}>
          {(p) => (
            <PasswordInput
              autoComplete="new-password"
              placeholder="At least 12 characters"
              {...p}
              {...form.register("newPassword")}
            />
          )}
        </Field>
        <SaveStatus
          saved={m.isSuccess}
          error={m.error && !(m.error instanceof ApiError && m.error.fields) ? m.error : null}
        />
        <Button variant="raised" type="submit" loading={m.isPending}>
          Change password
        </Button>
      </form>
    </Section>
  );
}

function SessionsList() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["auth", "sessions"], queryFn: () => api<SessionInfo[]>("/auth/sessions") });
  const [revoking, setRevoking] = useState<string | null>(null);
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/auth/sessions/${id}`, { method: "DELETE" }),
    onMutate: (id) => setRevoking(id),
    onSettled: () => {
      setRevoking(null);
      void qc.invalidateQueries({ queryKey: ["auth", "sessions"] });
    },
  });
  return (
    <Section title="Active sessions" description="Devices currently signed in to your account.">
      {q.isPending && (
        <div className="space-y-2" role="status" aria-label="Loading sessions">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      )}
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {revoke.isError && (
        <Alert tone="error" className="mb-3">
          Couldn't sign that session out. Try again.
        </Alert>
      )}
      {q.data && (
        <ul className="divide-y divide-border">
          {q.data.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium break-words" title={s.userAgent ?? undefined}>
                  {deviceName(s.userAgent)}
                  {s.current && (
                    <Badge variant="secondary" className="ml-2">
                      This device
                    </Badge>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Last active {new Date(s.lastSeenAt).toLocaleString()}
                </p>
              </div>
              {!s.current && (
                <Button
                  variant="outline"
                  size="sm"
                  loading={revoking === s.id}
                  onClick={() => revoke.mutate(s.id)}
                >
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** A readable device name from a browser's user-agent text, e.g. "iPhone · Safari". */
export function deviceName(ua: string | null | undefined): string {
  if (!ua) return "Unknown device";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Linux|X11/.test(ua)
              ? "Linux"
              : null;
  const browser = /Claude\//.test(ua)
    ? "Claude app"
    : /Edg\//.test(ua)
      ? "Edge"
      : /Firefox\//.test(ua) || /FxiOS/.test(ua)
        ? "Firefox"
        : /CriOS|Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  return [os, browser].filter(Boolean).join(" · ") || "Unknown device";
}

export function DataExport() {
  return (
    <Section
      title="Your data"
      description="Download a copy whenever you like. Keep backups somewhere safe: they contain all your records."
    >
      <div className="flex max-w-2xl flex-wrap gap-3">
        <Button asChild>
          <a href="/api/v1/export" download>
            <Download aria-hidden /> Download full backup (JSON)
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href="/api/v1/export/transactions.csv" download>
            <Download aria-hidden /> Download transactions (CSV)
          </a>
        </Button>
      </div>
      <p className="mt-3 max-w-2xl text-xs text-muted-foreground">
        The backup holds tasks, habits, goals, finance, calendar and holidays. Money is in paisa. The CSV
        opens in Excel or Google Sheets.
      </p>
    </Section>
  );
}

const TABS = [
  { to: "/settings", label: "Profile", end: true },
  { to: "/settings/preferences", label: "Preferences" },
  { to: "/settings/security", label: "Security" },
  { to: "/settings/data", label: "Your data" },
];

export function SettingsPage() {
  const { preferences } = useAuth();
  return (
    <>
      <PageHeader title="Settings" />
      <nav
        aria-label="Settings sections"
        className="tabs-scroll mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b"
      >
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              cn(
                "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-5">
        <Routes>
          <Route index element={<ProfileForm />} />
          <Route path="preferences" element={preferences ? <PreferencesForm prefs={preferences} /> : null} />
          <Route
            path="security"
            element={
              <>
                <PasswordForm />
                <SessionsList />
              </>
            }
          />
          <Route path="data" element={<DataExport />} />
          <Route path="*" element={<Navigate to="/settings" replace />} />
        </Routes>
      </div>
    </>
  );
}
