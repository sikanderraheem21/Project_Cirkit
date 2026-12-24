import { CircleUserRound, LogIn } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";
import { SignOutButton } from "./sign-out-button";

const itemClasses =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-input px-2 text-sm font-medium text-muted hover:text-ink sm:px-3";

const HOME = { STUDENT: "/", MENTOR: "/volunteer", ADMIN: "/admin" } as const;

/** The header's account area. Reads the session cookie, so render it inside <Suspense>. */
export async function AccountMenu() {
  const [t, session] = await Promise.all([getTranslations("auth.header"), currentSession()]);

  if (!session) {
    return (
      <Link href="/sign-in" className={itemClasses}>
        <LogIn size={20} aria-hidden="true" className="rtl:-scale-x-100" />
        <span className="sr-only sm:not-sr-only">{t("signIn")}</span>
      </Link>
    );
  }

  return (
    <div className="flex items-center">
      {/* Hidden on phones so the header fits at 360 px; Sign out shows they are signed in. */}
      <Link
        href={HOME[session.role]}
        className={itemClasses.replace("inline-flex", "hidden sm:inline-flex")}
        title={t("signedInAs", { name: session.name })}
      >
        <CircleUserRound size={20} aria-hidden="true" />
        <span className="sr-only">{t("signedInAs", { name: session.name })}</span>
        <bdi aria-hidden="true" className="max-w-32 truncate">
          {session.name}
        </bdi>
      </Link>
      <SignOutButton />
    </div>
  );
}

/** Same size as the signed-out link, so the header does not jump while the session is read. */
export function AccountMenuFallback() {
  return <span aria-hidden="true" className="inline-block min-h-11 min-w-11" />;
}
