"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { deleteSaved, renameSaved } from "@/lib/saved/client";
import { TITLE_MAX } from "@/lib/saved/limits";

const actionClasses =
  "inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm font-medium text-muted hover:text-ink disabled:opacity-50";

/** Rename and Remove for one saved project. The list is read again after either. */
export function ProjectActions({ id, title }: { id: string; title: string }) {
  const t = useTranslations("saved");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    setFailed((await work()) !== null);
    setBusy(false);
    router.refresh();
  }

  function rename() {
    const typed = window.prompt(t("renamePrompt"), title)?.trim().slice(0, TITLE_MAX);
    if (typed && typed !== title) void act(() => renameSaved(id, typed));
  }

  function remove() {
    if (window.confirm(t("removeConfirm", { title }))) void act(() => deleteSaved(id));
  }

  return (
    <div className="mt-auto flex flex-wrap items-center gap-1">
      <button type="button" onClick={rename} disabled={busy} className={actionClasses}>
        <Pencil className="size-4" aria-hidden="true" />
        {t("rename")}
      </button>
      <button type="button" onClick={remove} disabled={busy} className={actionClasses}>
        <Trash2 className="size-4" aria-hidden="true" />
        {t("remove")}
      </button>
      {failed && (
        <p role="alert" className="w-full text-sm text-warn-fg">
          {t("problem.offline")}
        </p>
      )}
    </div>
  );
}
