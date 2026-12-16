import { assertDisposableTestDatabaseUrl } from "./database-url.mjs";

export {
  assertDisposableTestDatabaseUrl,
  databaseNameFromUrl,
  isDisposableTestDatabaseName,
  isDisposableTestDatabaseUrl,
  parseDatabaseUrl
} from "./database-url.mjs";

export function resolveDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (env.NODE_ENV === "test" && env.TEST_DATABASE_URL) {
    return env.TEST_DATABASE_URL;
  }

  if (env.DATABASE_URL) {
    return env.DATABASE_URL;
  }

  if (env.TEST_DATABASE_URL) {
    return env.TEST_DATABASE_URL;
  }

  throw new Error("DATABASE_URL or TEST_DATABASE_URL is required");
}

/**
 * Test migrations and other destructive setup need an explicit disposable test URL.
 * `DATABASE_URL` is never used as a fallback: in production it points at the live schema.
 */
export function resolveTestDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (env.NODE_ENV !== "test") {
    throw new Error(
      `Refusing to resolve the test database URL outside NODE_ENV=test (got "${env.NODE_ENV ?? ""}").`
    );
  }

  if (!env.TEST_DATABASE_URL) {
    throw new Error(
      "TEST_DATABASE_URL must be defined before running test migrations; DATABASE_URL is not used as a test fallback."
    );
  }

  assertDisposableTestDatabaseUrl(env.TEST_DATABASE_URL);
  return env.TEST_DATABASE_URL;
}
