import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { MACHINES } from "@/lib/arena/machines";
import { PARTS } from "@/lib/parts";
import { STARTER_PROJECTS } from "@/lib/projects";
import { SITE_URL } from "@/lib/site";

const PATHS = [
  "",
  "/library",
  "/projects",
  "/arena",
  ...PARTS.map((p) => `/library/${p.slug}`),
  ...STARTER_PROJECTS.map((p) => `/workspace/${p.slug}`),
  ...MACHINES.map((m) => `/arena/${m}`),
];

/** Every public page in both languages, each pointing at the other. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.flatMap((path) => {
    const languages = Object.fromEntries(
      routing.locales.map((l) => [l, `${SITE_URL}/${l}${path}`]),
    );
    return Object.values(languages).map((url) => ({ url, alternates: { languages } }));
  });
}
