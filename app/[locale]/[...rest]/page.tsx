import { notFound } from "next/navigation";
import { Suspense } from "react";
import NotFoundPage from "@/app/[locale]/not-found";

async function MarkNotFound({ params }: { params: PageProps<"/[locale]/[...rest]">["params"] }) {
  await params;
  notFound();
  return null;
}

/**
 * Any address with no page of its own. Next shows not-found.tsx only when a route asks for it
 * (next-intl docs, "Error files", read 2026-12-28). Asking at the top of the page sends an empty
 * document that waits for JavaScript, so the message is in the page and notFound() runs after it.
 */
export default function UnknownPage({ params }: PageProps<"/[locale]/[...rest]">) {
  return (
    <>
      <NotFoundPage />
      <Suspense fallback={null}>
        <MarkNotFound params={params} />
      </Suspense>
    </>
  );
}
