import type { DatabaseSync } from "node:sqlite";
import type { Category } from "../types/index.js";
import slugify from "slugify";

function makeSlug(name: string): string {
  return slugify(name, { lower: true, strict: true, locale: "ru" }) || `cat-${Date.now()}`;
}

export function listCategories(db: DatabaseSync): Category[] {
  return db.prepare("SELECT * FROM categories ORDER BY name ASC").all() as unknown as Category[];
}

export function getCategoryById(db: DatabaseSync, id: number): Category | null {
  return (db.prepare("SELECT * FROM categories WHERE id = ?").get(id) as Category | undefined) ?? null;
}

export function createCategory(db: DatabaseSync, name: string): number {
  const slug = makeSlug(name);
  const result = db.prepare("INSERT INTO categories (name, slug) VALUES (?, ?)").run(name.trim(), slug);
  return Number(result.lastInsertRowid);
}

export function updateCategory(db: DatabaseSync, id: number, name: string): boolean {
  const slug = makeSlug(name);
  const result = db.prepare("UPDATE categories SET name = ?, slug = ? WHERE id = ?").run(name.trim(), slug, id);
  return Number(result.changes) > 0;
}

export function deleteCategory(db: DatabaseSync, id: number): { ok: boolean; reason?: string } {
  const ref = db.prepare("SELECT COUNT(*) as c FROM events WHERE category_id = ?").get(id) as { c: number };
  if (ref.c > 0) {
    return { ok: false, reason: `Нельзя удалить категорию: с ней связано мероприятий — ${ref.c}. Сначала перенесите или удалите их.` };
  }
  const result = db.prepare("DELETE FROM categories WHERE id = ?").run(id);
  return { ok: Number(result.changes) > 0 };
}
