import { SignatureCard } from "@/components/ui/signature-card";
import { currentSession } from "@/lib/auth/current";
import { ListingForm } from "./listing-form";
import { SignInPrompt } from "./sign-in-prompt";

/** The upload form for signed-in people; everyone else is asked to sign in first, and told why. */
export async function ShareGate() {
  const session = await currentSession();
  if (!session) return <SignInPrompt reason="share" />;
  return (
    <SignatureCard>
      <ListingForm />
    </SignatureCard>
  );
}

/** Shown for a moment while the session is read. */
export function ShareGateSkeleton() {
  return <div aria-hidden="true" className="h-64 animate-pulse rounded-card bg-line-soft" />;
}
