import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";

type Queryable = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>;
};

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
  dbReady?: Promise<void>;
  dbSeeded?: Promise<void>;
};

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ready();
  return sqlReady<T>(text, params);
}

export async function sqlReady<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await bootReady();
  const db = await getDb();
  return (await db.query<T>(text, params)).rows;
}

export async function withTx<T>(fn: (q: typeof sql) => Promise<T>): Promise<T> {
  await ready();
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await cache.dbPool.connect();
    try {
      await client.query("begin");
      const q = (async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows as R[]) as typeof sql;
      const result = await fn(q);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
  const db = await getLocal();
  return db.transaction(async (tx) => {
    const q = (async <R = Record<string, unknown>>(text: string, params: unknown[] = []) =>
      (await tx.query<R>(text, params)).rows) as typeof sql;
    return fn(q);
  });
}

async function bootReady(): Promise<void> {
  cache.dbReady ??= boot().catch((error: unknown) => {
    cache.dbReady = undefined;
    throw error;
  });
  await cache.dbReady;
}

async function ready(): Promise<void> {
  await bootReady();
  cache.dbSeeded ??= import("./seed")
    .then((mod) => mod.ensureSeed())
    .catch((error: unknown) => {
      cache.dbSeeded = undefined;
      throw error;
    });
  await cache.dbSeeded;
  const building =
    process.env.npm_lifecycle_event === "build" ||
    process.env.NEXT_PHASE === "phase-production-build";
  if (!building) {
    void import("./studio-sync")
      .then((mod) => mod.startStudioPoller())
      .catch(() => undefined);
  }
}

async function boot(): Promise<void> {
  if (databaseUrl === "") {
    const building =
      process.env.npm_lifecycle_event === "build" ||
      process.env.NEXT_PHASE === "phase-production-build";
    if (published && !building) {
      throw new Error(
        "DATABASE_URL is not set: declare the database in cursor-app.json and publish again",
      );
    }
    await getLocal();
  }
}

async function getDb(): Promise<Queryable> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return cache.dbPool as unknown as Queryable;
  }
  return getLocal();
}

async function getLocal(): Promise<PGlite> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map(
        (r) => r.name,
      ),
    );
    const files = (await readdir("migrations").catch(() => []))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
