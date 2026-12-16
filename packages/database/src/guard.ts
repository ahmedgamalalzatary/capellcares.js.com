import { mysqlPool } from "./client.js";
import { databaseNameFromUrl, isDisposableTestDatabaseName, resolveDatabaseUrl } from "./env.js";

type PoolWithConnectionConfig = {
  pool?: {
    config?: {
      connectionConfig?: {
        database?: string;
      };
    };
  };
};

/** The schema name mysql2 resolved for this pool. Read from the driver's own config, never from the env text. */
export function connectionDatabaseName(pool: unknown): string {
  const database = (pool as PoolWithConnectionConfig | null)?.pool?.config?.connectionConfig?.database;

  if (typeof database !== "string" || database.length === 0) {
    throw new Error("Could not read the connected database name from the mysql2 pool configuration");
  }

  return database;
}

/**
 * Refuse destructive test setup unless the *open pool* is connected to an explicitly disposable schema and
 * the current environment still resolves to that same schema. Re-reading the environment alone is not enough:
 * the pool was created at import time and changing the URL afterwards must not bless it.
 */
export function assertDisposableTestConnection(
  env: NodeJS.ProcessEnv = process.env,
  pool: unknown = mysqlPool
): void {
  const connectedName = connectionDatabaseName(pool);

  if (!isDisposableTestDatabaseName(connectedName)) {
    throw new Error(
      `Refusing to run destructive test setup: the open MySQL pool is connected to "${connectedName}", ` +
        "which is not an explicitly disposable test schema."
    );
  }

  let configuredName: string;
  try {
    configuredName = databaseNameFromUrl(resolveDatabaseUrl(env));
  } catch (error) {
    throw new Error(
      `Refusing to run destructive test setup: the current environment no longer resolves to a valid database URL ` +
        `(the open pool is connected to "${connectedName}").`,
      { cause: error }
    );
  }

  if (configuredName !== connectedName) {
    throw new Error(
      `Refusing to run destructive test setup: the environment now targets "${configuredName}" but the open pool ` +
        `is connected to "${connectedName}". Restart the process instead of changing the database URL after import.`
    );
  }
}
