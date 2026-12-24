/**
 * Loads the verified parts library and starter projects into the database.
 * data/parts/*.json and data/projects/*.json are the source of truth; this mirrors them
 * into SQLite so the agents (M4) can query them. Safe to run many times (upserts by slug).
 *
 *   pnpm db:seed
 */
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient, type Level, type PartCategory } from "../lib/generated/prisma/client";
import { PARTS } from "../lib/parts";
import { STARTER_PROJECTS } from "../lib/projects";

// Not lib/db: that module is marked server-only for the Next.js app.
const db = new PrismaClient({
  adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" }),
});

const toCategory = (c: string) => c.toUpperCase() as PartCategory;
const toLevel = (l: string) => l.toUpperCase() as Level;

async function main() {
  for (const part of PARTS) {
    const fields = {
      name: part.name.en,
      category: toCategory(part.category),
      level: toLevel(part.level),
      ratedVoltage: part.ratedVoltage?.max ?? null,
      salvageable: part.salvageable,
      wokwiElement: part.wokwiElement,
      data: part,
      deletedAt: null,
    };
    await db.part.upsert({
      where: { slug: part.slug },
      create: { slug: part.slug, ...fields },
      update: fields,
    });
  }

  for (const project of STARTER_PROJECTS) {
    const fields = {
      title: project.title.en,
      level: toLevel(project.level),
      impactTag: project.impactTag,
      data: project,
      deletedAt: null,
    };
    await db.starterProject.upsert({
      where: { slug: project.slug },
      create: { slug: project.slug, ...fields },
      update: fields,
    });
  }

  // Parts or projects removed from data/ are soft-deleted, never dropped (keeps sync history).
  const now = new Date();
  await db.part.updateMany({
    where: { slug: { notIn: PARTS.map((p) => p.slug) }, deletedAt: null },
    data: { deletedAt: now },
  });
  await db.starterProject.updateMany({
    where: { slug: { notIn: STARTER_PROJECTS.map((p) => p.slug) }, deletedAt: null },
    data: { deletedAt: now },
  });

  console.log(`Seeded ${PARTS.length} parts and ${STARTER_PROJECTS.length} starter projects.`);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
