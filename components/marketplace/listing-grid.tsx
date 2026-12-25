import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { currentSession } from "@/lib/auth/current";
import { listFeed } from "@/lib/marketplace/list-listings";
import { ListingFeed } from "./listing-feed";
import { SignInPrompt } from "./sign-in-prompt";

/**
 * The Marketplace is for signed-in members: everyone else gets the sign-in card. Reads the cookie
 * and the parts per request, so it sits inside <Suspense> on the page. The first list comes with
 * the page; after that the feed keeps itself up to date.
 */
export async function ListingGrid() {
  const session = await currentSession();
  if (!session) return <SignInPrompt reason="see" />;

  const [t, listings] = await Promise.all([
    getTranslations("marketplace"),
    listFeed(session.userId),
  ]);
  return (
    <>
      <Link href="/marketplace/new" className={buttonClasses("accent", "mb-10")}>
        <Plus aria-hidden="true" className="size-4" />
        {t("addPart")}
      </Link>
      <ListingFeed initial={listings} initialNow={new Date().toISOString()} />
    </>
  );
}
