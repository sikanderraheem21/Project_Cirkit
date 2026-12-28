/**
 * The public address of the site. Vercel sets this variable without "https://", in previews too
 * (vercel.com/docs/environment-variables/system-environment-variables, read 2026-12-28).
 */
export const SITE_URL = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "project-cirkit.vercel.app"}`;
