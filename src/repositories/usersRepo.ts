import type { DatabaseSync } from "node:sqlite";
import type { SafeUser, User, Role } from "../types/index.js";

export function findByEmail(db: DatabaseSync, email: string): User | null {
  const row = db.prepare("SELECT * FROM users WHERE email = $email COLLATE NOCASE").get({ $email: email.trim().toLowerCase() });
  return (row as User | undefined) ?? null;
}

export function findById(db: DatabaseSync, id: number): User | null {
  const row = db.prepare("SELECT * FROM users WHERE id = $id").get({ $id: id });
  return (row as User | undefined) ?? null;
}

export function createUser(
  db: DatabaseSync,
  data: { name: string; email: string; password_hash: string; role?: Role }
): number {
  const stmt = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES ($name, $email, $password_hash, $role)"
  );
  const result = stmt.run({
    $name: data.name.trim(),
    $email: data.email.trim().toLowerCase(),
    $password_hash: data.password_hash,
    $role: data.role ?? "visitor",
  });
  return Number(result.lastInsertRowid);
}

export function updateProfile(db: DatabaseSync, id: number, data: { name: string; email: string }): boolean {
  const result = db.prepare("UPDATE users SET name = $name, email = $email WHERE id = $id").run({
    $id: id,
    $name: data.name.trim(),
    $email: data.email.trim().toLowerCase(),
  });
  return Number(result.changes) > 0;
}

export function updatePasswordHash(db: DatabaseSync, id: number, password_hash: string): boolean {
  const result = db.prepare("UPDATE users SET password_hash = $hash WHERE id = $id").run({ $id: id, $hash: password_hash });
  return Number(result.changes) > 0;
}

export function toSafeUser(user: User): SafeUser {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
