import { LogIn } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { SignatureCard } from "@/components/ui/signature-card";
import { Link } from "@/i18n/navigation";

/** The Marketplace is for signed-in members only: say so, say why, and point to sign-in. */
export async function SignInPrompt({ reason }: { reason: "see" | "share" }) {
  const t = await getTranslations("marketplace.signIn");
  return (
    <SignatureCard>
      <div className="flex flex-col items-start gap-3">
        <LogIn aria-hidden="true" className="size-8 text-muted rtl:-scale-x-100" />
        <h2 className="text-2xl">{t(`${reason}.title`)}</h2>
        <p className="text-muted">{t(`${reason}.why`)}</p>
        <Link href="/sign-in" className={buttonClasses("primary", "mt-2")}>
          {t("button")}
          <ButtonArrow />
        </Link>
      </div>
    </SignatureCard>
  );
}
