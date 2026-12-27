import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config/index.js";

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!db) {
    throw new Error("Database not initialized. Call initDb() first.");
  }
  return db;
}

export function initDb(): DatabaseSync {
  if (db) return db;

  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  db = new DatabaseSync(config.dbPath);

  // Pragmas for correctness and concurrency.
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA synchronous = NORMAL;");

  // Unicode-aware lower() for Cyrillic search (SQLite's built-in LOWER is ASCII-only).
  db.function("ulower", { deterministic: true }, (value: unknown) => {
    return typeof value === "string" ? value.toLocaleLowerCase("ru-RU") : (value as any);
  });

  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
