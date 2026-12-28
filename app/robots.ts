import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/site";

/** Pages that are no use in a search result. This hides nothing: the pages check who is signed in. */
const NOT_FOR_SEARCH = routing.locales.flatMap((l) =>
  ["admin", "mentor", "plan", "tokens"].map((page) => `/${l}/${page}`),
);

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...NOT_FOR_SEARCH],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
