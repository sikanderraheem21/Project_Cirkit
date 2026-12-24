/**
 * Applies prisma/migrations to the Turso database (the one Vercel uses), in order, once each.
 *
 *   pnpm db:turso   # needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env or the environment
 *
 * The migrations are the same SQL the local SQLite file gets from `prisma migrate`. Applied ones are
 * recorded in `_cirkit_migrations`, so running it again only applies new migrations.
 */
import { createClient } from "@libsql/client";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) throw new Error("Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN) first.");
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

  await client.execute(
    "CREATE TABLE IF NOT EXISTS _cirkit_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const done = new Set(
    (await client.execute("SELECT name FROM _cirkit_migrations")).rows.map((r) => String(r.name)),
  );

  const dir = path.join("prisma", "migrations");
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  let applied = 0;
  for (const name of names) {
    if (done.has(name)) continue;
    const sql = readFileSync(path.join(dir, name, "migration.sql"), "utf8");
    // The migration and its record succeed or fail together.
    await client.executeMultiple(
      `BEGIN;\n${sql}\nINSERT INTO _cirkit_migrations (name, applied_at) VALUES ('${name}', datetime('now'));\nCOMMIT;`,
    );
    console.log(`applied ${name}`);
    applied++;
  }
  console.log(applied ? `${applied} migration(s) applied.` : "Already up to date.");
  client.close();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
