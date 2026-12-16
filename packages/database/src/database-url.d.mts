export declare class DatabaseUrlError extends Error {
  constructor(message: string);
}

export declare function parseDatabaseUrl(databaseUrl: string): { databaseName: string };
export declare function databaseNameFromUrl(databaseUrl: string): string;
export declare function isDisposableTestDatabaseName(databaseName: string): boolean;
export declare function isDisposableTestDatabaseUrl(databaseUrl: string): boolean;
export declare function assertDisposableTestDatabaseUrl(databaseUrl: string): void;
export declare function uniqueTestDatabaseName(baseName: string, runId: string): string;
export declare function withDatabaseName(databaseUrl: string, databaseName: string): string;
export declare function adminDatabaseUrl(databaseUrl: string): string;
