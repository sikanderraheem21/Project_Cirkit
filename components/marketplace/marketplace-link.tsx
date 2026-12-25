import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";

type Props = {
  className: string;
  children: ReactNode;
  /** Wraps the link in a <nav> with this label (the header), so no empty landmark is left behind. */
  navLabel?: string;
};

/**
 * A link to the Marketplace that only signed-in members see (the Marketplace is members-only).
 * Reads the session cookie, so render it inside <Suspense>.
 */
export async function MarketplaceLink({ className, children, navLabel }: Props) {
  if (!(await currentSession())) return null;
  const link = (
    <Link href="/marketplace" className={className}>
      {children}
    </Link>
  );
  return navLabel ? <nav aria-label={navLabel}>{link}</nav> : link;
}
