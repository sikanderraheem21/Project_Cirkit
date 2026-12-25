"use client";

import { CircleCheck, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button, ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { LISTING_CATEGORIES } from "@/lib/marketplace/categories";
import { LISTING_CONDITIONS } from "@/lib/marketplace/conditions";
import { LISTING_LIMITS as L } from "@/lib/marketplace/limits";
import type { CreateListingResponse, ListingField } from "@/lib/marketplace/schema";
import { LocationPicker, type Coordinates } from "./location-picker";
import { PhotoPicker } from "./photo-picker";

type Problem = ListingField | "photoUnreadable" | "tooLarge" | "failed" | "signIn" | "tooMany";
type TextField = "name" | "description" | "area";

const inputClasses =
  "w-full rounded-input border bg-surface px-3 text-base placeholder:text-muted/80 aria-[invalid=true]:border-warn-fg";

/** Checks the fields before sending, so a slow connection does not upload a photo for nothing. */
function firstTextProblem(data: FormData): TextField | "category" | "condition" | null {
  const length = (key: string) => String(data.get(key) ?? "").trim().length;
  if (length("name") < L.nameMin) return "name";
  if (length("description") < L.descriptionMin) return "description";
  if (!data.get("category")) return "category";
  if (!data.get("condition")) return "condition";
  if (length("area") < L.areaMin) return "area";
  return null;
}

function problemOf(body: CreateListingResponse): Problem | null {
  if (body.ok) return null;
  if (body.reason === "too-large") return "tooLarge";
  if (body.reason === "bad-photo") return "photoUnreadable";
  if (body.reason === "signIn" || body.reason === "tooMany") return body.reason;
  return body.field ?? "failed";
}

export function ListingForm() {
  const t = useTranslations("marketplace.form");
  const tc = useTranslations("marketplace.categories");
  const tcond = useTranslations("marketplace.conditions");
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
        <label htmlFor="listing-category" className="font-semibold">
          {t("category")}
        </label>
        <select
          id="listing-category"
          name="category"
          defaultValue=""
          aria-invalid={invalid("category")}
          aria-describedby={invalid("category") ? "category-error" : undefined}
          className={`${inputClasses} min-h-12 border-border-input`}
        >
          <option value="" disabled>
            {t("categoryPlaceholder")}
          </option>
          {LISTING_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {tc(c)}
            </option>
          ))}
        </select>
        {invalid("category") && (
          <p id="category-error" className="text-sm font-medium text-warn-fg" role="alert">
            {t("errors.category")}
          </p>
        )}
      </div>

      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={invalid("condition") ? "condition-error" : undefined}
      >
        <legend className="mb-2 font-semibold">{t("condition")}</legend>
        <div className="flex flex-wrap gap-2">
          {LISTING_CONDITIONS.map((c) => (
            <label
              key={c}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border bg-surface px-4 text-sm font-medium has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus ${
                invalid("condition") ? "border-warn-fg" : "border-border-input"
              }`}
            >
              <input type="radio" name="condition" value={c} className="sr-only" />
              {tcond(c)}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted">{t("conditionHint")}</p>
        {invalid("condition") && (
          <p id="condition-error" className="text-sm font-medium text-warn-fg" role="alert">
            {t("errors.condition")}
          </p>
        )}
      </fieldset>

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

      {(problem === "failed" || problem === "tooMany") && (
        <p className="text-sm font-medium text-warn-fg" role="alert">
          {t(`errors.${problem}`)}
        </p>
      )}
      {problem === "signIn" && (
        <p className="text-sm font-medium text-warn-fg" role="alert">
          {t("errors.signIn")}{" "}
          <Link href="/sign-in" className="underline">
            {t("signInLink")}
          </Link>
        </p>
      )}

      <Button type="submit" disabled={sending} className="w-fit">
        {sending ? t("sending") : t("submit")}
        {!sending && <ButtonArrow />}
      </Button>
    </form>
  );
}
