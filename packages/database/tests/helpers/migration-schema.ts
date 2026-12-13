import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";

/** Builds a disposable schema at the revision immediately before `targetTag`, lets a test seed legacy data,
 * applies the real migration file, and then drops the whole schema. Nothing here touches the shared test database. */
const migrationsDir = resolve(import.meta.dirname, "../../drizzle/migrations");
const journal = JSON.parse(readFileSync(resolve(migrationsDir, "meta/_journal.json"), "utf8")) as {
  entries: Array<{ idx: number; tag: string }>;
};

export type MigrationSchema = {
  /** Rows only; the field and connection metadata are discarded. */
  query: (sql: string, params?: unknown[]) => Promise<any[]>;
  /** Applies the target migration file's statements, in order. */
  migrateTarget: () => Promise<void>;
  schemaName: string;
  db: ReturnType<typeof drizzle>;
};

let counter = 0;

function statementsFor(tag: string): string[] {
  return readFileSync(resolve(migrationsDir, `${tag}.sql`), "utf8")
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);
}

export async function withPreviousSchema(targetTag: string, body: (schema: MigrationSchema) => Promise<void>) {
  const baseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!baseUrl) throw new Error("TEST_DATABASE_URL or DATABASE_URL is required");
  const base = new URL(baseUrl);
  const databaseName = base.pathname.replace(/^\//, "");
  assert.match(databaseName, /(^|[_-])(test|testing)([_-]|$)/i,
    "the migration harness needs a disposable test schema as its base");

  const target = journal.entries.find((entry) => entry.tag === targetTag);
  if (!target) throw new Error(`Unknown migration ${targetTag}`);

  const schemaName = `${databaseName}_mig_${process.pid}_${counter++}`;
  const connectionOptions = {
    host: base.hostname,
    port: base.port ? Number(base.port) : 3306,
    user: decodeURIComponent(base.username),
    password: decodeURIComponent(base.password)
  };

  const admin = await mysql.createConnection(connectionOptions);
  await admin.query(`CREATE DATABASE \`${schemaName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  const connection = await mysql.createConnection({ ...connectionOptions, database: schemaName });
  try {
    for (const entry of journal.entries) {
      if (entry.idx >= target.idx) break;
      for (const statement of statementsFor(entry.tag)) await connection.query(statement);
    }
    await body({
      db: drizzle(connection),
      query: async (sql, params) => {
        const [rows] = await connection.query(sql, params);
        return rows as any[];
      },
      migrateTarget: async () => {
        for (const statement of statementsFor(targetTag)) await connection.query(statement);
      },
      schemaName
    });
  } finally {
    await connection.end();
    await admin.query(`DROP DATABASE IF EXISTS \`${schemaName}\``);
    await admin.end();
  }
}
