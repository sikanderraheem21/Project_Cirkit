import "server-only";
import { clientIp } from "@/lib/auth/http";
import { createLimiter } from "@/lib/auth/rate-limit";

/**
 * Limits on the routes anyone can call without signing in, so one visitor cannot spend the AI budget
 * or tie up the server. A build is about 4 AI requests; a classroom often shares one address.
 *
 * shortcut: counted in memory, so each server instance on Vercel keeps its own count. The hard stops
 * are outside the code: a monthly spend limit in the Claude Console, and a Vercel Firewall rate limit.
 *
 * The address is x-forwarded-for: Vercel sets it to the visitor's public address and does not pass on
 * one the visitor made up (vercel.com/docs/headers/request-headers, read 2026-12-28). With no proxy in
 * front (plain Docker) a visitor can fake it; the total AI limit still holds.
 */
const TEN_MINUTES = 10 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

const aiPerAddress = createLimiter(60, TEN_MINUTES);
const aiTotal = createLimiter(300, HOUR);
const workPerAddress = createLimiter(200, TEN_MINUTES);
const signUpPerAddress = createLimiter(40, HOUR);

/** For requests that may call Claude. */
export const allowAi = (request: Request) =>
  aiPerAddress.hit(clientIp(request)) && aiTotal.hit("all");

/** For compiling and simulating. */
export const allowWork = (request: Request) => workPerAddress.hit(clientIp(request));

/** For new accounts: each one costs a password hash and a database row. */
export const allowSignUp = (request: Request) => signUpPerAddress.hit(clientIp(request));
