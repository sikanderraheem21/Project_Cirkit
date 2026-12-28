import { Plus } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";
import { listProjects } from "@/lib/saved/projects";
import { ProjectActions } from "./project-actions";

/**
 * The signed-in person's saved projects, above the ready-made ones. Reads the session, so render
 * it inside <Suspense>. Signed out it shows nothing: the lab's Save button explains signing in.
 */
export async function MyProjects() {
  const session = await currentSession();
  if (!session) return null;
  const [t, tProjects, format, projects] = await Promise.all([
    getTranslations("saved"),
    getTranslations("projects"),
    getFormatter(),
    listProjects(session.userId),
  ]);

  return (
    <section aria-labelledby="mine-title" data-testid="my-projects" className="mb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="mine-title" className="text-2xl sm:text-3xl">
          {t("mineTitle")}
        </h2>
        <Link href="/workspace/blank" className={buttonClasses("secondary")}>
          <Plus className="size-5" aria-hidden="true" />
          {t("new")}
        </Link>
      </div>
      {projects.length === 0 ? (
        <p className="mt-3 max-w-2xl text-muted">{t("mineEmpty")}</p>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <li
              key={p.id}
              className="flex flex-col gap-2 rounded-card border border-line bg-surface p-5"
            >
              <Link
                href={`/workspace/saved/${p.id}`}
                className="text-xl font-semibold hover:underline"
              >
                <bdi>{p.title}</bdi>
              </Link>
              <p className="text-sm text-muted">
                {tProjects("parts", { count: p.parts })} ·{" "}
                {t("changed", { date: format.dateTime(p.updatedAt, { dateStyle: "medium" }) })}
              </p>
              <ProjectActions id={p.id} title={p.title} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
