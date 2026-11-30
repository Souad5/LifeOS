import { zodResolver } from "@hookform/resolvers/zod";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  setupSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
  type SetupInput,
} from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { User } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { api, ApiError, applyFieldErrors } from "@/lib/api";
import { getRememberedEmail, setRememberedEmail } from "@/lib/remembered-email";
import { SESSION_KEY } from "./auth-context";
import { FormCard, FormSubmit, FramedInput, FramedPasswordInput, MailIcon } from "./framed-form";
import { OtpInput } from "./otp-input";

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[450px] flex-col justify-center px-4 py-10">
      <p className="mb-6 text-lg font-semibold tracking-tight">Sk-Life</p>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mb-6 mt-1 text-muted-foreground">{subtitle}</p>
      <FormCard>{children}</FormCard>
    </main>
  );
}

export function LoginPage() {
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [remembered] = useState(getRememberedEmail);
  const [remember, setRemember] = useState(remembered !== "");
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: "onChange",
    defaultValues: { email: remembered, password: "" },
  });
  const m = useMutation({
    mutationFn: (v: LoginInput) => api("/auth/login", { method: "POST", body: v }),
    onSuccess: (_d, v) => {
      // Only after a successful sign-in, and only the email.
      setRememberedEmail(remember ? v.email : null);
      // Never show what a previous sign-in left remembered on this device.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "auth" });
      return qc.invalidateQueries({ queryKey: SESSION_KEY });
    },
    onError: (e) => {
      if (!applyFieldErrors(e, form.setError))
        setFormError(e instanceof ApiError ? e.message : "Sign-in failed.");
    },
  });
  const { errors } = form.formState;
  return (
    <AuthLayout title="Sign in" subtitle="Welcome back.">
      <form
        noValidate
        className="flex flex-col gap-2.5"
        onSubmit={form.handleSubmit((v) => {
          setFormError(null);
          m.mutate(v);
        })}
      >
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="Email" labelClassName="font-semibold" error={errors.email?.message}>
          {(p) => (
            <FramedInput
              icon={<MailIcon />}
              type="email"
              autoComplete="username"
              autoFocus={remembered === ""}
              placeholder="you@example.com"
              {...p}
              {...form.register("email")}
            />
          )}
        </Field>
        <Field label="Password" labelClassName="font-semibold" error={errors.password?.message}>
          {(p) => (
            <FramedPasswordInput
              autoComplete="current-password"
              placeholder="Enter your password"
              {...p}
              {...form.register("password")}
            />
          )}
        </Field>
        <div className="mt-1 flex min-h-11 items-center gap-2.5 md:min-h-0">
          <Checkbox id="remember-email" checked={remember} onCheckedChange={(c) => setRemember(c === true)} />
          <Label htmlFor="remember-email" className="text-sm font-normal">
            Remember my email
          </Label>
        </div>
        <FormSubmit loading={m.isPending}>Sign in</FormSubmit>
        <Link to="/forgot-password" className="mx-auto py-2 text-sm font-medium text-primary hover:underline">
          Forgot password?
        </Link>
      </form>
    </AuthLayout>
  );
}

/** Seconds between codes, so the button can't be used to flood an inbox. Matches the server cooldown. */
const RESEND_SECONDS = 60;

/** Counts down a resend cooldown; returns the seconds left and a function to start it. */
function useCooldown(): [number, () => void] {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [until]);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  return [left, () => {
    const t = Date.now();
    setNow(t);
    setUntil(t + RESEND_SECONDS * 1000);
  }];
}

/** Forgot password: an email with a 6-digit code, then the code and a new password. */
export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  return (
    <AuthLayout
      title="Reset your password"
      subtitle={
        sentTo === null
          ? "Enter your email and we'll send you a 6-digit code."
          : "Enter the code from your email and choose a new password."
      }
    >
      {sentTo === null ? (
        <ForgotEmailStep onSent={setSentTo} />
      ) : (
        <ResetCodeStep email={sentTo} />
      )}
      <Link to="/login" className="mx-auto mt-4 text-sm font-medium text-primary hover:underline">
        Back to sign in
      </Link>
    </AuthLayout>
  );
}

function ForgotEmailStep({ onSent }: { onSent: (email: string) => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onChange",
    defaultValues: { email: "" },
  });
  const m = useMutation({
    mutationFn: (v: ForgotPasswordInput) => api("/auth/password/forgot", { method: "POST", body: v }),
    // The server gives the same answer for every email, so this step always moves on.
    onSuccess: (_d, v) => onSent(v.email),
    onError: (e) => {
      if (!applyFieldErrors(e, form.setError))
        setFormError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-2.5"
      onSubmit={form.handleSubmit((v) => {
        setFormError(null);
        m.mutate(v);
      })}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      <Field label="Email" labelClassName="font-semibold" error={errors.email?.message}>
        {(p) => (
          <FramedInput
            icon={<MailIcon />}
            type="email"
            autoComplete="username"
            autoFocus
            placeholder="you@example.com"
            {...p}
            {...form.register("email")}
          />
        )}
      </Field>
      <FormSubmit loading={m.isPending}>Send code</FormSubmit>
    </form>
  );
}

function ResetCodeStep({ email }: { email: string }) {
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const [left, startCooldown] = useCooldown();
  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    mode: "onChange",
    defaultValues: { email, code: "", newPassword: "" },
  });
  const resend = useMutation({
    mutationFn: () => api("/auth/password/forgot", { method: "POST", body: { email } }),
    onSuccess: () => {
      startCooldown();
      toast.success("A new code is on its way.");
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : "Could not send a new code."),
  });
  const reset = useMutation({
    mutationFn: (v: ResetPasswordInput) => api("/auth/password/reset", { method: "POST", body: v }),
    onSuccess: () => {
      toast.success("Password changed. Sign in with your new password.");
      navigate("/login", { replace: true });
    },
    onError: (e) => {
      if (!applyFieldErrors(e, form.setError))
        setFormError(e instanceof ApiError ? e.message : "Could not reset your password.");
    },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-2.5"
      onSubmit={form.handleSubmit((v) => {
        setFormError(null);
        reset.mutate({ ...v, email });
      })}
    >
      {formError && <Alert tone="error">{formError}</Alert>}
      <Controller
        control={form.control}
        name="code"
        render={({ field }) => (
          <Field
            label="Code"
            labelClassName="font-semibold"
            hint={`Sent to ${email}. It expires in 10 minutes.`}
            error={errors.code?.message}
          >
            {(p) => (
              <OtpInput
                id={p.id}
                describedBy={p["aria-describedby"]}
                invalid={p["aria-invalid"]}
                autoFocus
                value={field.value}
                onChange={field.onChange}
              />
            )}
          </Field>
        )}
      />
      <Field
        label="New password"
        labelClassName="font-semibold"
        hint="At least 12 characters."
        error={errors.newPassword?.message}
      >
        {(p) => (
          <FramedPasswordInput
            autoComplete="new-password"
            placeholder="New password"
            {...p}
            {...form.register("newPassword")}
          />
        )}
      </Field>
      <FormSubmit loading={reset.isPending}>Change password</FormSubmit>
      <button
        type="button"
        disabled={left > 0 || resend.isPending}
        onClick={() => resend.mutate()}
        className="mx-auto py-2 text-sm font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
      >
        {left > 0 ? `Send a new code in ${left}s` : "Send a new code"}
      </button>
    </form>
  );
}

export function SetupPage() {
  const qc = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<SetupInput>({
    resolver: zodResolver(setupSchema),
    mode: "onChange",
    defaultValues: { email: "", password: "", displayName: "" },
  });
  const m = useMutation({
    mutationFn: (v: SetupInput) =>
      api("/auth/setup", { method: "POST", body: { ...v, displayName: v.displayName || undefined } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: SESSION_KEY }),
    onError: (e) => {
      if (!applyFieldErrors(e, form.setError))
        setFormError(e instanceof ApiError ? e.message : "Setup failed.");
    },
  });
  const { errors } = form.formState;
  return (
    <AuthLayout
      title="Set up Sk-Life"
      subtitle="Create the owner account for this private instance. This only works once."
    >
      <form
        noValidate
        className="flex flex-col gap-2.5"
        onSubmit={form.handleSubmit((v) => {
          setFormError(null);
          m.mutate(v);
        })}
      >
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="Name (optional)" labelClassName="font-semibold" error={errors.displayName?.message}>
          {(p) => (
            <FramedInput
              icon={<User className="size-5" aria-hidden />}
              autoComplete="name"
              placeholder="Your name"
              {...p}
              {...form.register("displayName")}
            />
          )}
        </Field>
        <Field label="Email" labelClassName="font-semibold" error={errors.email?.message}>
          {(p) => (
            <FramedInput
              icon={<MailIcon />}
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              {...p}
              {...form.register("email")}
            />
          )}
        </Field>
        <Field
          label="Password"
          labelClassName="font-semibold"
          hint="At least 12 characters."
          error={errors.password?.message}
        >
          {(p) => (
            <FramedPasswordInput
              autoComplete="new-password"
              placeholder="At least 12 characters"
              {...p}
              {...form.register("password")}
            />
          )}
        </Field>
        <FormSubmit loading={m.isPending}>Create account</FormSubmit>
      </form>
    </AuthLayout>
  );
}
