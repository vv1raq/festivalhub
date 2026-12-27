import type { DatabaseSync } from "node:sqlite";
import type { EventFilters, EventRow, EventWithDetails, Paged } from "../types/index.js";

const BASE_SELECT = `
  SELECT
    e.*,
    c.name AS category_name,
    c.slug AS category_slug,
    v.name AS venue_name,
    v.city AS venue_city,
    v.address AS venue_address,
    COALESCE(SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END), 0) AS booked_count,
    (e.capacity - COALESCE(SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END), 0)) AS free_seats,
    CAST(ROUND(
      COALESCE(SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END), 0) * 100.0 / e.capacity
    ) AS INTEGER) AS occupancy_percent
  FROM events e
  JOIN categories c ON c.id = e.category_id
  JOIN venues v ON v.id = e.venue_id
  LEFT JOIN registrations r ON r.event_id = e.id
`;

const GROUP_BY = ` GROUP BY e.id `;

function mapEvent(row: Record<string, unknown>): EventWithDetails {
  return {
    ...(row as unknown as EventWithDetails),
    booked_count: Number(row.booked_count),
    free_seats: Number(row.free_seats),
    occupancy_percent: Number(row.occupancy_percent),
  };
}

export function listEvents(db: DatabaseSync, filters: EventFilters = {}): Paged<EventWithDetails> {
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  if (filters.q && filters.q.trim()) {
    where.push("(ulower(e.title) LIKE ulower($q) OR ulower(e.description) LIKE ulower($q))");
    params.$q = `%${filters.q.trim()}%`;
  }
  if (filters.category) {
    where.push("c.slug = $category");
    params.$category = filters.category;
  }
  if (filters.venue) {
    where.push("e.venue_id = $venue");
    params.$venue = Number(filters.venue);
  }
  if (filters.date) {
    where.push("date(e.starts_at) = date($date)");
    params.$date = filters.date;
  }

  const whereSql = where.length ? ` WHERE ${where.join(" AND ")}` : "";

  const sortMap: Record<string, string> = {
    date_asc: "e.starts_at ASC, e.title ASC",
    date_desc: "e.starts_at DESC, e.title ASC",
    title_asc: "e.title ASC",
    seats_desc: "free_seats DESC, e.starts_at ASC",
  };
  const orderBy = sortMap[filters.sort ?? "date_asc"] ?? sortMap.date_asc;

  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(filters.limit) || 9));
  const offset = (page - 1) * limit;

  const countSql = `
    SELECT COUNT(*) as total FROM (
      SELECT e.id
      FROM events e
      JOIN categories c ON c.id = e.category_id
      JOIN venues v ON v.id = e.venue_id
      ${whereSql}
      GROUP BY e.id
    )
  `;
  const total = (db.prepare(countSql).get(params as any) as { total: number }).total;

  const sql = `${BASE_SELECT} ${whereSql} ${GROUP_BY} ORDER BY ${orderBy} LIMIT $limit OFFSET $offset`;
  const rows = db.prepare(sql).all({ ...params, $limit: limit, $offset: offset } as any) as Record<string, unknown>[];

  return {
    items: rows.map(mapEvent),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export function getEventById(db: DatabaseSync, id: number): EventWithDetails | null {
  const sql = `${BASE_SELECT} WHERE e.id = $id ${GROUP_BY}`;
  const row = db.prepare(sql).get({ $id: id }) as Record<string, unknown> | undefined;
  return row ? mapEvent(row) : null;
}

export function getEventBySlug(db: DatabaseSync, slug: string): EventWithDetails | null {
  const sql = `${BASE_SELECT} WHERE e.slug = $slug ${GROUP_BY}`;
  const row = db.prepare(sql).get({ $slug: slug }) as Record<string, unknown> | undefined;
  return row ? mapEvent(row) : null;
}

export function listUpcoming(db: DatabaseSync, limit = 6): EventWithDetails[] {
  const sql = `
    ${BASE_SELECT}
    WHERE datetime(e.ends_at) >= datetime('now')
    ${GROUP_BY}
    ORDER BY e.starts_at ASC
    LIMIT $limit
  `;
  const rows = db.prepare(sql).all({ $limit: limit }) as Record<string, unknown>[];
  return rows.map(mapEvent);
}

export function createEvent(
  db: DatabaseSync,
  data: Omit<EventRow, "id" | "created_at">
): number {
  const stmt = db.prepare(`
    INSERT INTO events (category_id, venue_id, title, slug, description, starts_at, ends_at, capacity, image_path)
    VALUES ($category_id, $venue_id, $title, $slug, $description, $starts_at, $ends_at, $capacity, $image_path)
  `);
  const result = stmt.run({
    $category_id: data.category_id,
    $venue_id: data.venue_id,
    $title: data.title,
    $slug: data.slug,
    $description: data.description,
    $starts_at: data.starts_at,
    $ends_at: data.ends_at,
    $capacity: data.capacity,
    $image_path: data.image_path ?? null,
  });
  return Number(result.lastInsertRowid);
}

export function updateEvent(
  db: DatabaseSync,
  id: number,
  data: Partial<Omit<EventRow, "id" | "created_at">>
): boolean {
  const fields: string[] = [];
  const params: Record<string, unknown> = { $id: id };

  const allowed = [
    "category_id",
    "venue_id",
    "title",
    "slug",
    "description",
    "starts_at",
    "ends_at",
    "capacity",
    "image_path",
  ] as const;

  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = $${key}`);
      params[`$${key}`] = data[key] as unknown;
    }
  }
  if (fields.length === 0) return false;
  const stmt = db.prepare(`UPDATE events SET ${fields.join(", ")} WHERE id = $id`);
  const result = stmt.run(params as any);
  return Number(result.changes) > 0;
}

export function deleteEvent(db: DatabaseSync, id: number): boolean {
  const result = db.prepare("DELETE FROM events WHERE id = $id").run({ $id: id });
  return Number(result.changes) > 0;
}

export function slugExists(db: DatabaseSync, slug: string, excludeId?: number): boolean {
  if (excludeId) {
    const row = db.prepare("SELECT 1 FROM events WHERE slug = $slug AND id != $id").get({ $slug: slug, $id: excludeId });
    return !!row;
  }
  const row = db.prepare("SELECT 1 FROM events WHERE slug = $slug").get({ $slug: slug });
  return !!row;
}
