"use client";

import { Eye, EyeOff, GraduationCap, HeartHandshake } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";

type Role = "student" | "volunteer";
type Mode = "create" | "signIn";
type Field = "username" | "name" | "email" | "login" | "password";
type FormProblem = "wrong" | "tooMany" | "offline" | "invalid" | "server";

/** The routes' reply (lib/auth/http.ts AuthReply), kept here so no server module reaches the browser. */
type Reply =
  | { ok: true; role: Role | "admin"; name: string }
  | { ok: false; reason: string; fields?: Record<string, string> };

const inputClasses =
  "min-h-11 w-full rounded-input border border-border-input bg-surface px-3 text-base " +
  "placeholder:text-muted/80 aria-[invalid=true]:border-warn-fg";

const FIELD_REASONS = new Set(["short", "long", "chars", "contact", "email", "taken"]);

export function SignInForm({ locale }: { locale: string }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [role, setRole] = useState<Role>("student");
  const [mode, setMode] = useState<Mode>("create");
  const [showPassword, setShowPassword] = useState(false);
  const [fields, setFields] = useState<Partial<Record<Field, string>>>({});
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [sending, setSending] = useState(false);

  function clear() {
    setFields({});
    setProblem(null);
  }

  function fieldMessage(field: Field): string | null {
    const reason = fields[field];
    if (!reason) return null;
    if (reason === "taken")
      return t(field === "email" ? "error.emailTaken" : "error.usernameTaken");
    return FIELD_REASONS.has(reason) ? t(`error.${reason}`) : t("error.invalid");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body =
      mode === "signIn"
        ? { login: data.login ?? "", password: data.password ?? "" }
        : { ...data, role, locale };
    setSending(true);
    clear();
    try {
      const response = await fetch(mode === "signIn" ? "/api/auth/sign-in" : "/api/auth/sign-up", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      // Our server failed (not the student's internet): say so, instead of "can't be reached".
      if (response.status >= 500) {
        setProblem("server");
        setSending(false);
        return;
      }
      const reply = (await response.json()) as Reply;
      if (reply.ok) {
        router.push(
          reply.role === "admin" ? "/admin" : reply.role === "volunteer" ? "/volunteer" : "/",
        );
        router.refresh();
        return;
      }
      if (reply.fields && Object.keys(reply.fields).length > 0) setFields(reply.fields);
      else if (reply.reason === "wrong" || reply.reason === "tooMany") setProblem(reply.reason);
      else setProblem("invalid");
    } catch {
      setProblem("offline");
    }
    setSending(false);
  }

  const passwordHint =
    mode === "create"
      ? t(role === "student" ? "hint.passwordStudent" : "hint.passwordVolunteer")
      : undefined;

  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("roleLabel")}</legend>
        <div className="grid grid-cols-2 gap-2">
          <RoleOption
            checked={role === "student"}
            onChange={() => {
              setRole("student");
              clear();
            }}
            icon={<GraduationCap aria-hidden="true" className="size-5" />}
            label={t("role.student")}
          />
          <RoleOption
            checked={role === "volunteer"}
            onChange={() => {
              setRole("volunteer");
              clear();
            }}
            icon={<HeartHandshake aria-hidden="true" className="size-5" />}
            label={t("role.volunteer")}
          />
        </div>
        <p className="mt-2 text-sm text-muted">{t(`roleHint.${role}`)}</p>
      </fieldset>

      <form onSubmit={submit} noValidate className="flex flex-col gap-4" key={`${role}-${mode}`}>
        <h2 className="text-2xl">{t(`mode.${mode}`)}</h2>

        {mode === "signIn" ? (
          <TextField
            name="login"
            label={t(role === "student" ? "field.username" : "field.email")}
            autoComplete="username"
            type={role === "student" ? "text" : "email"}
            error={fieldMessage("login")}
          />
        ) : role === "student" ? (
          <TextField
            name="username"
            label={t("field.username")}
            hint={t("hint.username")}
            autoComplete="username"
            maxLength={20}
            error={fieldMessage("username")}
          />
        ) : (
          <>
            <TextField
              name="name"
              label={t("field.name")}
              autoComplete="name"
              maxLength={60}
              error={fieldMessage("name")}
            />
            <TextField
              name="email"
              label={t("field.email")}
              type="email"
              autoComplete="email"
              maxLength={120}
              error={fieldMessage("email")}
            />
          </>
        )}

        <TextField
          name="password"
          label={t("field.password")}
          hint={passwordHint}
          type={showPassword ? "text" : "password"}
          autoComplete={mode === "create" ? "new-password" : "current-password"}
          maxLength={72}
          error={fieldMessage("password")}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-pressed={showPassword}
              aria-label={t(showPassword ? "hidePassword" : "showPassword")}
              className="absolute inset-y-0 end-0 inline-flex min-w-11 items-center justify-center text-muted hover:text-ink"
            >
              {showPassword ? (
                <EyeOff aria-hidden="true" className="size-5" />
              ) : (
                <Eye aria-hidden="true" className="size-5" />
              )}
            </button>
          }
        />

        {problem && (
          <p role="alert" className="rounded-input bg-warn-bg px-3 py-2 text-sm text-warn-fg">
            {problem === "wrong"
              ? t(role === "student" ? "error.wrongStudent" : "error.wrongVolunteer")
              : t(`error.${problem}`)}
          </p>
        )}

        <Button type="submit" arrow disabled={sending} className="w-full sm:w-auto sm:self-start">
          {sending
            ? t("working")
            : mode === "signIn"
              ? t("submit.signIn")
              : t(role === "student" ? "submit.createStudent" : "submit.createVolunteer")}
        </Button>
      </form>

      <button
        type="button"
        onClick={() => {
          setMode(mode === "create" ? "signIn" : "create");
          clear();
        }}
        className="min-h-11 self-start text-sm font-semibold underline underline-offset-4"
      >
        {t(mode === "create" ? "switchToSignIn" : "switchToCreate")}
      </button>
    </div>
  );
}

function RoleOption({
  checked,
  onChange,
  icon,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <label
      className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-input border-2 px-3 font-semibold has-focus-visible:outline-2 has-focus-visible:outline-focus ${
        checked ? "border-ink bg-lime-tint" : "border-line bg-surface text-muted hover:border-ink"
      }`}
    >
      <input type="radio" name="role" checked={checked} onChange={onChange} className="sr-only" />
      {icon}
      {label}
    </label>
  );
}

function TextField({
  name,
  label,
  hint,
  error,
  trailing,
  type = "text",
  ...rest
}: {
  name: Field;
  label: string;
  hint?: string;
  error: string | null;
  trailing?: ReactNode;
  type?: string;
  autoComplete?: string;
  maxLength?: number;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      <div className="relative">
        <input
          id={id}
          name={name}
          type={type}
          dir={type === "email" || name === "username" || name === "login" ? "ltr" : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          className={`${inputClasses} ${trailing ? "pe-11" : ""}`}
          autoCapitalize="none"
          spellCheck={false}
          {...rest}
        />
        {trailing}
      </div>
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-warn-fg">
          {error}
        </p>
      )}
    </div>
  );
}
