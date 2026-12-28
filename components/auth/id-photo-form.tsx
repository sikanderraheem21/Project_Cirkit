"use client";

import { IdCard, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { shrinkPhoto } from "@/lib/marketplace/shrink-photo";

type Problem = "badPhoto" | "offline" | "notAllowed" | "tooMany";

/**
 * A volunteer sends a photo of their ID for an admin to check (M7). The photo is shrunk and
 * re-encoded on the phone, which also drops its metadata; the server strips it again.
 */
export function IdPhotoForm() {
  const t = useTranslations("auth.volunteer");
  const router = useRouter();
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sent, setSent] = useState(false);

  // Free the preview's memory when it is replaced or the form goes away.
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function choose(file: File | undefined) {
    setProblem(null);
    if (!file) return;
    try {
      const shrunk = await shrinkPhoto(file);
      setPhoto(shrunk);
      setPreview(URL.createObjectURL(shrunk));
    } catch {
      setPhoto(null);
      setPreview(null);
      setProblem("badPhoto");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!photo) return setProblem("badPhoto");
    const data = new FormData();
    data.set("photo", photo, "id.jpg");
    setSending(true);
    try {
      const res = await fetch("/api/mentor/id-photo", { method: "POST", body: data });
      const reply = (await res.json()) as { ok: boolean; reason?: string };
      if (reply.ok) {
        setSent(true);
        router.refresh();
      } else {
        const known = reply.reason === "notAllowed" || reply.reason === "tooMany";
        setProblem(known ? (reply.reason as Problem) : "badPhoto");
      }
    } catch {
      setProblem("offline");
    }
    setSending(false);
  }

  if (sent) {
    return (
      <p role="status" className="rounded-input bg-success-bg px-3 py-2 text-success-fg">
        {t("idSent")}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-button border border-ink px-4 text-[15px] font-semibold has-focus-visible:outline-2 has-focus-visible:outline-focus">
        <IdCard className="size-5" aria-hidden="true" />
        {photo ? t("idChange") : t("idPick")}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
      </label>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- a local preview (blob URL), never uploaded elsewhere
        <img
          src={preview}
          alt=""
          className="max-h-48 w-auto self-start rounded-input border border-line"
        />
      )}
      {problem && (
        <p role="alert" className="rounded-input bg-warn-bg px-3 py-2 text-sm text-warn-fg">
          {t(`idError.${problem}`)}
        </p>
      )}
      <Button type="submit" disabled={!photo || sending} className="self-start">
        <Upload className="size-4" aria-hidden="true" />
        {sending ? t("idSending") : t("idSend")}
      </Button>
    </form>
  );
}
