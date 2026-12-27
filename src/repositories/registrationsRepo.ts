import type { DatabaseSync } from "node:sqlite";
import type { Paged, RegistrationWithEvent, RegistrationWithUser } from "../types/index.js";

export type BookResult =
  | { ok: true; registrationId: number }
  | { ok: false; code: "NOT_FOUND" | "NO_SEATS" | "ALREADY_REGISTERED" | "ALREADY_CANCELLED"; error: string };

export function bookEvent(db: DatabaseSync, userId: number, eventId: number): BookResult {
  // BEGIN IMMEDIATE takes a write lock up front, preventing the race condition
  // where two requests both read "1 seat left" and both insert.
  db.exec("BEGIN IMMEDIATE");
  try {
    const event = db
      .prepare("SELECT id, capacity, title FROM events WHERE id = $eventId")
      .get({ $eventId: eventId }) as { id: number; capacity: number; title: string } | undefined;

    if (!event) {
      db.exec("ROLLBACK");
      return { ok: false, code: "NOT_FOUND", error: "Мероприятие не найдено." };
    }

    const existing = db
      .prepare("SELECT id, status FROM registrations WHERE user_id = $userId AND event_id = $eventId")
      .get({ $userId: userId, $eventId: eventId }) as { id: number; status: string } | undefined;

    if (existing && existing.status === "confirmed") {
      db.exec("ROLLBACK");
      return { ok: false, code: "ALREADY_REGISTERED", error: "Вы уже записаны на это мероприятие." };
    }

    const booked = db
      .prepare("SELECT COUNT(*) as c FROM registrations WHERE event_id = $eventId AND status = 'confirmed'")
      .get({ $eventId: eventId }) as { c: number };

    if (booked.c >= event.capacity) {
      db.exec("ROLLBACK");
      return { ok: false, code: "NO_SEATS", error: "Свободных мест больше нет." };
    }

    let registrationId: number;
    if (existing && existing.status === "cancelled") {
      // Re-activate cancelled registration (keeps unique constraint intact)
      db.prepare(
        "UPDATE registrations SET status = 'confirmed', created_at = datetime('now') WHERE id = $id"
      ).run({ $id: existing.id });
      registrationId = existing.id;
    } else {
      const result = db
        .prepare("INSERT INTO registrations (user_id, event_id, status) VALUES ($userId, $eventId, 'confirmed')")
        .run({ $userId: userId, $eventId: eventId });
      registrationId = Number(result.lastInsertRowid);
    }

    db.exec("COMMIT");
    return { ok: true, registrationId };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function cancelRegistration(
  db: DatabaseSync,
  registrationId: number,
  userId: number,
  isOrganizer = false
): { ok: boolean; error?: string } {
  db.exec("BEGIN IMMEDIATE");
  try {
    const reg = db
      .prepare("SELECT id, user_id, status FROM registrations WHERE id = $id")
      .get({ $id: registrationId }) as { id: number; user_id: number; status: string } | undefined;

    if (!reg) {
      db.exec("ROLLBACK");
      return { ok: false, error: "Запись не найдена." };
    }
    if (!isOrganizer && reg.user_id !== userId) {
      db.exec("ROLLBACK");
      return { ok: false, error: "Нельзя отменить чужую запись." };
    }
    if (reg.status === "cancelled") {
      db.exec("ROLLBACK");
      return { ok: false, error: "Запись уже отменена." };
    }

    db.prepare("UPDATE registrations SET status = 'cancelled' WHERE id = $id").run({ $id: registrationId });
    db.exec("COMMIT");
    return { ok: true };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function listUserRegistrations(db: DatabaseSync, userId: number): RegistrationWithEvent[] {
  const sql = `
    SELECT
      r.*,
      e.title AS event_title,
      e.slug AS event_slug,
      e.starts_at,
      e.ends_at,
      v.name AS venue_name,
      e.image_path
    FROM registrations r
    JOIN events e ON e.id = r.event_id
    JOIN venues v ON v.id = e.venue_id
    WHERE r.user_id = $userId
    ORDER BY r.created_at DESC
  `;
  return db.prepare(sql).all({ $userId: userId }) as unknown as RegistrationWithEvent[];
}

export function listUserUpcomingRegistrations(db: DatabaseSync, userId: number, limit = 5): RegistrationWithEvent[] {
  const sql = `
    SELECT
      r.*,
      e.title AS event_title,
      e.slug AS event_slug,
      e.starts_at,
      e.ends_at,
      v.name AS venue_name,
      e.image_path
    FROM registrations r
    JOIN events e ON e.id = r.event_id
    JOIN venues v ON v.id = e.venue_id
    WHERE r.user_id = $userId
      AND r.status = 'confirmed'
      AND datetime(e.ends_at) >= datetime('now')
    ORDER BY e.starts_at ASC
    LIMIT $limit
  `;
  return db.prepare(sql).all({ $userId: userId, $limit: limit }) as unknown as RegistrationWithEvent[];
}

export interface AdminRegistrationFilters {
  q?: string;
  eventId?: number;
  date?: string;
  page?: number;
  limit?: number;
}

export function listRegistrationsForAdmin(db: DatabaseSync, filters: AdminRegistrationFilters = {}): Paged<RegistrationWithUser> {
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  if (filters.q && filters.q.trim()) {
    where.push("(ulower(u.name) LIKE ulower($q) OR ulower(e.title) LIKE ulower($q) OR ulower(u.email) LIKE ulower($q))");
    params.$q = `%${filters.q.trim()}%`;
  }
  if (filters.eventId) {
    where.push("r.event_id = $eventId");
    params.$eventId = filters.eventId;
  }
  if (filters.date) {
    where.push("date(r.created_at) = date($date)");
    params.$date = filters.date;
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(filters.limit) || 20));
  const offset = (page - 1) * limit;

  const countSql = `
    SELECT COUNT(*) as total
    FROM registrations r
    JOIN users u ON u.id = r.user_id
    JOIN events e ON e.id = r.event_id
    ${whereSql}
  `;
  const total = (db.prepare(countSql).get(params as any) as { total: number }).total;

  const sql = `
    SELECT
      r.*,
      u.name AS user_name,
      u.email AS user_email,
      e.title AS event_title,
      e.starts_at
    FROM registrations r
    JOIN users u ON u.id = r.user_id
    JOIN events e ON e.id = r.event_id
    ${whereSql}
    ORDER BY r.created_at DESC
    LIMIT $limit OFFSET $offset
  `;
  const items = db.prepare(sql).all({ ...params, $limit: limit, $offset: offset } as any) as unknown as RegistrationWithUser[];

  return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export function getUserRegistrationForEvent(db: DatabaseSync, userId: number, eventId: number) {
  return db
    .prepare("SELECT id, status FROM registrations WHERE user_id = $userId AND event_id = $eventId")
    .get({ $userId: userId, $eventId: eventId }) as { id: number; status: string } | undefined ?? null;
}
