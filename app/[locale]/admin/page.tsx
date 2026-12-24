import { Check, EyeOff, X } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminAction } from "@/components/admin/admin-action";
import { SiteHeader } from "@/components/layout/site-header";
import { buttonClasses, ButtonArrow } from "@/components/ui/button";
import { SignatureCard } from "@/components/ui/signature-card";
import { Link } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";
import { openReports } from "@/lib/mentor/reports";
import { actorFor } from "@/lib/mentor/threads";
import { pendingVolunteers } from "@/lib/mentor/volunteers";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** Admins check volunteers' IDs and look at reported messages (M7). */
export default function AdminPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-3xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
        <Suspense fallback={<div className="min-h-96" />}>
          <AdminPanels />
        </Suspense>
      </main>
    </>
  );
}

async function AdminPanels() {
  const [t, format, session] = await Promise.all([
    getTranslations("admin"),
    getFormatter(),
    currentSession(),
  ]);
  const admin = session?.role === "ADMIN" ? await actorFor(session) : null;
  if (!admin) {
    return (
      <SignatureCard>
        <p className="text-[17px]">{t("signIn")}</p>
        <Link href="/sign-in" className={buttonClasses("primary", "mt-5")}>
          {t("signInLink")}
          <ButtonArrow />
        </Link>
      </SignatureCard>
    );
  }
  const [volunteers, reports] = await Promise.all([pendingVolunteers(admin), openReports(admin)]);
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });

  return (
    <>
      <h1 className="text-[32px] sm:text-[44px]">{t("title")}</h1>
      <p className="mt-3 mb-8 text-[17px] text-muted">{t("intro")}</p>

      <section aria-labelledby="admin-volunteers" className="mb-10">
        <h2 id="admin-volunteers" className="mb-4 text-2xl">
          {t("volunteers")}
        </h2>
        {volunteers.length === 0 && <p className="text-muted">{t("noVolunteers")}</p>}
        <ul className="flex flex-col gap-4">
          {volunteers.map((v) => (
            <li
              key={v.userId}
              className="rounded-card border border-line bg-surface p-4"
              data-testid="admin-volunteer"
            >
              <p className="font-semibold">
                <bdi>{v.name}</bdi>
              </p>
              <p className="text-sm text-muted" dir="ltr">
                {v.email}
              </p>
              <p className="text-sm text-muted">{t("joined", { date: date(v.joinedAt) })}</p>
              {v.hasPhoto ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- private, uncached, admins only */}
                  <img
                    src={`/api/moderation/volunteers/${v.userId}/photo`}
                    alt={t("photoAlt", { name: v.name })}
                    className="my-3 max-h-72 w-auto rounded-input border border-line"
                  />
                  <AdminAction
                    url="/api/moderation/volunteers"
                    doneText={t("decided")}
                    choices={[
                      {
                        label: t("verify"),
                        body: { userId: v.userId, decision: "verify" },
                        primary: true,
                        icon: <Check className="size-4" aria-hidden="true" />,
                      },
                      {
                        label: t("reject"),
                        body: { userId: v.userId, decision: "reject" },
                        icon: <X className="size-4" aria-hidden="true" />,
                      },
                    ]}
                  />
                </>
              ) : (
                <p className="mt-2 text-sm text-muted">{t("noPhoto")}</p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="admin-reports">
        <h2 id="admin-reports" className="mb-4 text-2xl">
          {t("reports")}
        </h2>
        {reports.length === 0 && <p className="text-muted">{t("noReports")}</p>}
        <ul className="flex flex-col gap-4">
          {reports.map((r) => (
            <li
              key={r.id}
              className="rounded-card border border-line bg-surface p-4"
              data-testid="admin-report"
            >
              <p className="text-sm text-muted">
                {t("reportedBy", { name: r.reporter })} · {date(r.createdAt)}
              </p>
              <p className="mt-1 text-sm">{t("reason", { reason: r.reason })}</p>
              {r.original !== null && (
                <div className="mt-3 rounded-input bg-paper p-3">
                  <p className="text-xs font-semibold text-muted">{t("original")}</p>
                  <p className="mt-1 text-sm font-semibold">
                    {t("wrote", { name: r.author ?? "" })}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap" dir="auto">
                    {r.original}
                  </p>
                </div>
              )}
              <div className="mt-3">
                <AdminAction
                  url={`/api/moderation/reports/${r.id}`}
                  doneText={t("closed")}
                  choices={[
                    {
                      label: t("hide"),
                      body: { hideMessage: true },
                      primary: true,
                      icon: <EyeOff className="size-4" aria-hidden="true" />,
                    },
                    { label: t("dismiss"), body: { hideMessage: false } },
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
