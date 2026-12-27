import type { DatabaseSync } from "node:sqlite";
import type { Venue } from "../types/index.js";

export function listVenues(db: DatabaseSync): Venue[] {
  return db.prepare("SELECT * FROM venues ORDER BY name ASC").all() as unknown as Venue[];
}

export function getVenueById(db: DatabaseSync, id: number): Venue | null {
  return (db.prepare("SELECT * FROM venues WHERE id = ?").get(id) as Venue | undefined) ?? null;
}

export function createVenue(db: DatabaseSync, data: { name: string; city: string; address: string }): number {
  const result = db
    .prepare("INSERT INTO venues (name, city, address) VALUES (?, ?, ?)")
    .run(data.name.trim(), data.city.trim() || "Москва", data.address.trim());
  return Number(result.lastInsertRowid);
}

export function updateVenue(db: DatabaseSync, id: number, data: { name: string; city: string; address: string }): boolean {
  const result = db
    .prepare("UPDATE venues SET name = ?, city = ?, address = ? WHERE id = ?")
    .run(data.name.trim(), data.city.trim() || "Москва", data.address.trim(), id);
  return Number(result.changes) > 0;
}

export function deleteVenue(db: DatabaseSync, id: number): { ok: boolean; reason?: string } {
  const ref = db.prepare("SELECT COUNT(*) as c FROM events WHERE venue_id = ?").get(id) as { c: number };
  if (ref.c > 0) {
    return { ok: false, reason: `Нельзя удалить площадку: с ней связано мероприятий — ${ref.c}. Сначала перенесите или удалите их.` };
  }
  const result = db.prepare("DELETE FROM venues WHERE id = ?").run(id);
  return { ok: Number(result.changes) > 0 };
}
