"use client";

import { CircleCheck, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button, ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { LISTING_LIMITS as L } from "@/lib/marketplace/limits";
import type { CreateListingResponse, ListingField } from "@/lib/marketplace/schema";
import { LocationPicker, type Coordinates } from "./location-picker";
import { PhotoPicker } from "./photo-picker";

type Problem = ListingField | "photoUnreadable" | "tooLarge" | "failed";
type TextField = "name" | "description" | "area";

const inputClasses =
  "w-full rounded-input border bg-surface px-3 text-base placeholder:text-muted/80 aria-[invalid=true]:border-warn-fg";

/** Checks the text fields before sending, so a slow connection does not upload a photo for nothing. */
function firstTextProblem(data: FormData): TextField | null {
  const length = (key: string) => String(data.get(key) ?? "").trim().length;
  if (length("name") < L.nameMin) return "name";
  if (length("description") < L.descriptionMin) return "description";
  if (length("area") < L.areaMin) return "area";
  return null;
}

function problemOf(body: CreateListingResponse): Problem | null {
  if (body.ok) return null;
  if (body.reason === "too-large") return "tooLarge";
  if (body.reason === "bad-photo") return "photoUnreadable";
  return body.field ?? "failed";
}

export function ListingForm() {
  const t = useTranslations("marketplace.form");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const textProblem = firstTextProblem(data);
    if (!photo || textProblem) return setProblem(photo ? textProblem : "photo");

    data.set("photo", photo, "photo.jpg");
    if (coords) {
      data.set("latitude", String(coords.latitude));
      data.set("longitude", String(coords.longitude));
    }

    setSending(true);
    setProblem(null);
    try {
      const response = await fetch("/api/marketplace", { method: "POST", body: data });
      const next = problemOf((await response.json()) as CreateListingResponse);
      if (next) setProblem(next);
      else setDone(true);
    } catch {
      setProblem("failed");
    } finally {
      setSending(false);
    }
  }

  function reset() {
    setPhoto(null);
    setCoords(null);
    setProblem(null);
    setDone(false);
  }

  if (done) {
    return (
      <div className="flex flex-col items-start gap-3" role="status">
        <CircleCheck aria-hidden="true" className="size-8 text-success-fg" />
        <h2 className="text-2xl">{t("done")}</h2>
        <p className="text-muted">{t("doneHint")}</p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button onClick={reset}>{t("addAnother")}</Button>
          <Link href="/marketplace" className={buttonClasses("secondary")}>
            {t("back")}
          </Link>
        </div>
      </div>
    );
  }

  const invalid = (field: ListingField) => problem === field;
  const message = (field: TextField) =>
    invalid(field) && (
      <p id={`${field}-error`} className="text-sm font-medium text-warn-fg" role="alert">
        {t(`errors.${field}`, { min: L[`${field}Min` as const], max: L[`${field}Max` as const] })}
      </p>
    );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <PhotoPicker
          photo={photo}
          invalid={problem === "photo" || problem === "photoUnreadable" || problem === "tooLarge"}
          onChange={(next) => {
            setPhoto(next);
            setProblem(null);
          }}
          onUnreadable={() => setProblem("photoUnreadable")}
        />
        {problem === "photo" && (
          <p className="text-sm font-medium text-warn-fg" role="alert">
            {t("errors.photo")}
          </p>
        )}
        {(problem === "photoUnreadable" || problem === "tooLarge") && (
          <p className="text-sm font-medium text-warn-fg" role="alert">
            {t(`errors.${problem}`)}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="listing-name" className="font-semibold">
          {t("name")}
        </label>
        <input
          id="listing-name"
          name="name"
          maxLength={L.nameMax}
          placeholder={t("namePlaceholder")}
          autoComplete="off"
          aria-invalid={invalid("name")}
          aria-describedby={invalid("name") ? "name-error" : undefined}
          className={`${inputClasses} min-h-12 border-border-input`}
        />
        {message("name")}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="listing-description" className="font-semibold">
          {t("description")}
        </label>
        <textarea
          id="listing-description"
          name="description"
          rows={4}
          maxLength={L.descriptionMax}
          placeholder={t("descriptionPlaceholder")}
          aria-invalid={invalid("description")}
          aria-describedby={invalid("description") ? "description-error" : undefined}
          className={`${inputClasses} border-border-input py-3`}
        />
        {message("description")}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="listing-area" className="font-semibold">
          {t("area")}
        </label>
        <input
          id="listing-area"
          name="area"
          maxLength={L.areaMax}
          placeholder={t("areaPlaceholder")}
          autoComplete="off"
          aria-invalid={invalid("area")}
          aria-describedby={invalid("area") ? "area-error area-hint" : "area-hint"}
          className={`${inputClasses} min-h-12 border-border-input`}
        />
        <p id="area-hint" className="text-sm text-muted">
          {t("areaHint")}
        </p>
        {message("area")}
      </div>

      <div className="flex flex-col gap-2">
        <LocationPicker coords={coords} onChange={setCoords} />
        {invalid("location") && (
          <p className="text-sm font-medium text-warn-fg" role="alert">
            {t("errors.location")}
          </p>
        )}
      </div>

      <p className="flex items-start gap-2 rounded-input bg-info-bg p-3 text-sm text-info-fg">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {t("contactNote")}
      </p>

      {problem === "failed" && (
        <p className="text-sm font-medium text-warn-fg" role="alert">
          {t("errors.failed")}
        </p>
      )}

      <Button type="submit" disabled={sending} className="w-fit">
        {sending ? t("sending") : t("submit")}
        {!sending && <ButtonArrow />}
      </Button>
    </form>
  );
}
