// Limits for saved projects, shared by the server and the lab. Zod-free (client code imports it).

/** One account keeps this many projects: plenty for a student, and a cap on what a script can store. */
export const MAX_PROJECTS = 30;
export const TITLE_MAX = 60;
/** A saved project's lab slug is this plus its id, so it never shares browser storage with a starter. */
export const SAVED_PREFIX = "saved-";

/** What the lab and the list show when saving goes wrong. */
export type SaveProblem = "signIn" | "full" | "offline" | "gone";
