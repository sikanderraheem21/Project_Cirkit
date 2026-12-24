import { Hero } from "@/components/landing/hero";
import { HelpSection } from "@/components/landing/help-section";
import { HowItWorks } from "@/components/landing/how-it-works";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LitStatement } from "@/components/landing/lit-statement";
import { ReuseView } from "@/components/landing/reuse-view";
import { YourTurn } from "@/components/landing/your-turn";
import { SiteHeader } from "@/components/layout/site-header";

/**
 * Home: the landing page, told as one scroll. The hero plays the whole idea (parts, a wire, a
 * test, a fix), How it works plays four pictures of the app, and the idea box closes the page.
 * Static: nothing here reads the session, except the header's account menu in its own Suspense.
 */
export default function LandingPage() {
  return (
    <>
      {/* Sticky on this page only, so the hero's stage can sit under it (hero.tsx). */}
      <div className="sticky top-0 z-40">
        <SiteHeader />
      </div>
      <main id="main" className="flex flex-col overflow-x-clip">
        <Hero />
        <HowItWorks />
        {/* The hero's wire travels down the margin here (wire-thread.tsx). The sections keep their
            own 1rem gutter; when the wire is thicker than that, the words move over by the
            difference. Unset with reduced motion. */}
        <div className="ps-[max(0px,calc(var(--thread-width,0px)-0.5rem))]">
          <HelpSection />
          <ReuseView />
          <LitStatement />
          <YourTurn />
        </div>
      </main>
      <LandingFooter />
    </>
  );
}
