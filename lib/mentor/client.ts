// Browser helpers for the mentor screens. Zod-free.

export type MentorProblem =
  "tooMany" | "offline" | "notAllowed" | "invalid" | "notFound" | "signIn";

const KNOWN: MentorProblem[] = ["tooMany", "notAllowed", "invalid", "notFound", "signIn"];

/** POSTs JSON to a mentor route. Null when it worked, else a reason the page can put in words. */
export async function postMentor(url: string, body: unknown): Promise<MentorProblem | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const reply = (await res.json().catch(() => ({}))) as { reason?: string };
    return KNOWN.find((k) => k === reply.reason) ?? "offline";
  } catch {
    return "offline";
  }
}
