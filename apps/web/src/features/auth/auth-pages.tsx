import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, setupSchema, type LoginInput, type SetupInput } from "@lifeos/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Field, Input, PasswordInput } from "@/components/ui/field";
import { Alert } from "@/components/ui/feedback";
import { api, ApiError, applyFieldErrors } from "@/lib/api";
import { getRememberedEmail, setRememberedEmail } from "@/lib/remembered-email";
import { SESSION_KEY } from "./auth-context";

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-10">
      <p className="mb-6 text-lg font-semibold tracking-tight">Sk-Life</p>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mb-6 mt-1 text-muted-foreground">{subtitle}</p>
      {children}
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
        className="space-y-4"
        onSubmit={form.handleSubmit((v) => {
          setFormError(null);
          m.mutate(v);
        })}
      >
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="Email" error={errors.email?.message}>
          {(p) => (
            <Input
              type="email"
              autoComplete="username"
              autoFocus={remembered === ""}
              placeholder="you@example.com"
              {...p}
              {...form.register("email")}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(p) => (
            <PasswordInput
              autoComplete="current-password"
              placeholder="Enter your password"
              {...p}
              {...form.register("password")}
            />
          )}
        </Field>
        <div className="flex min-h-11 items-center gap-2 md:min-h-0">
          <Checkbox id="remember-email" checked={remember} onCheckedChange={(c) => setRemember(c === true)} />
          <Label htmlFor="remember-email" className="font-normal">
            Remember my email
          </Label>
        </div>
        <Button type="submit" className="w-full" loading={m.isPending}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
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
        className="space-y-4"
        onSubmit={form.handleSubmit((v) => {
          setFormError(null);
          m.mutate(v);
        })}
      >
        {formError && <Alert tone="error">{formError}</Alert>}
        <Field label="Name (optional)" error={errors.displayName?.message}>
          {(p) => (
            <Input autoComplete="name" placeholder="Your name" {...p} {...form.register("displayName")} />
          )}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {(p) => (
            <Input
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              {...p}
              {...form.register("email")}
            />
          )}
        </Field>
        <Field label="Password" hint="At least 12 characters." error={errors.password?.message}>
          {(p) => (
            <PasswordInput
              autoComplete="new-password"
              placeholder="At least 12 characters"
              {...p}
              {...form.register("password")}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={m.isPending}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
