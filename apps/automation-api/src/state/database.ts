import Database from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface DatabaseOptions {
  databasePath?: string;
  resetDatabase?: boolean;
}

function resolveDatabasePath(databasePath?: string) {
  return resolve(process.cwd(), databasePath ?? "storage/local/blog-automation.sqlite");
}

function resolveMigrationPath() {
  return resolve(process.cwd(), "storage/migrations/001_initial_schema.sql");
}

export function openAutomationDatabase(options: DatabaseOptions = {}): Database.Database {
  const databasePath = resolveDatabasePath(options.databasePath);

  mkdirSync(dirname(databasePath), { recursive: true });

  if (options.resetDatabase && existsSync(databasePath)) {
    rmSync(databasePath, { force: true });
  }

  const database = new Database(databasePath);
  const migrationSql = readFileSync(resolveMigrationPath(), "utf8");

  database.pragma("journal_mode = WAL");
  database.exec(migrationSql);

  return database;
}