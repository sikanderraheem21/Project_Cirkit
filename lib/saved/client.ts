// Browser helpers for saved projects. Zod-free.
import type { Netlist } from "@/lib/netlist/schema";
import type { SaveProblem } from "./limits";

export type SaveBody = { title: string; base: string; netlist: Netlist; code: string };

const problemOf = (status: number): SaveProblem =>
  status === 401 ? "signIn" : status === 409 ? "full" : status === 404 ? "gone" : "offline";

async function send(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
  keepalive = false,
): Promise<{ id?: string } | SaveProblem> {
  try {
    const res = await fetch(url, {
      method,
      keepalive,
      ...(body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (!res.ok) return problemOf(res.status);
    return (await res.json().catch(() => ({}))) as { id?: string };
  } catch {
    return "offline";
  }
}

/** Saves a new project: its id, or why not. */
export async function saveNew(body: SaveBody): Promise<{ id: string } | SaveProblem> {
  const reply = await send("/api/projects", "POST", body);
  if (typeof reply === "string") return reply;
  return reply.id ? { id: reply.id } : "offline";
}

/** Each of these answers null when it worked, else why not. */
const done = (reply: { id?: string } | SaveProblem) => (typeof reply === "string" ? reply : null);
export const saveOver = async (id: string, body: SaveBody, keepalive = false) =>
  done(await send(`/api/projects/${id}`, "PUT", body, keepalive));
export const renameSaved = async (id: string, title: string) =>
  done(await send(`/api/projects/${id}`, "PATCH", { title }));
export const deleteSaved = async (id: string) => done(await send(`/api/projects/${id}`, "DELETE"));
