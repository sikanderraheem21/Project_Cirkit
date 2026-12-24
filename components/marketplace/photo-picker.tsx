"use client";

import { Camera } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { shrinkPhoto } from "@/lib/marketplace/shrink-photo";

type Props = {
  photo: Blob | null;
  onChange: (photo: Blob) => void;
  onUnreadable: () => void;
  invalid: boolean;
};

export function PhotoPicker({ photo, onChange, onUnreadable, invalid }: Props) {
  const t = useTranslations("marketplace.form");
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const previewRef = useRef<string | null>(null);

  // Free the preview's memory when the picker goes away (the form resets by unmounting it).
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const shrunk = await shrinkPhoto(file);
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = URL.createObjectURL(shrunk);
      setPreview(previewRef.current);
      onChange(shrunk);
    } catch {
      onUnreadable();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="font-semibold">{t("photo")}</span>
      {preview && (
        // A local blob preview: next/image cannot optimise it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt={t("photoAlt")}
          className="aspect-[4/3] w-full max-w-sm rounded-input border border-line object-cover"
        />
      )}
      <label
        className={`inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-button border px-5 text-[15px] font-semibold hover:bg-ink/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${invalid ? "border-warn-fg text-warn-fg" : "border-ink text-ink"}`}
      >
        <Camera aria-hidden="true" className="size-5" />
        {busy ? t("photoReading") : photo ? t("changePhoto") : t("choosePhoto")}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-invalid={invalid}
          aria-describedby="photo-hint"
          disabled={busy}
          onChange={(e) => void pick(e.target.files?.[0])}
        />
      </label>
      <p id="photo-hint" className="text-sm text-muted">
        {t("photoHint")}
      </p>
    </div>
  );
}
