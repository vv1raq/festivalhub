import type { DatabaseSync } from "node:sqlite";

export interface EventStats {
  id: number;
  title: string;
  starts_at: string;
  capacity: number;
  booked_count: number;
  free_seats: number;
  occupancy_percent: number;
}

export interface DashboardStats {
  totalEvents: number;
  totalRegistrations: number;
  totalUsers: number;
  registrationsLast7Days: number;
  topEvents: Array<{ id: number; title: string; booked_count: number; capacity: number }>;
  occupancy: EventStats[];
}

export function getDashboardStats(db: DatabaseSync): DashboardStats {
  const totalEvents = (db.prepare("SELECT COUNT(*) as c FROM events").get() as { c: number }).c;
  const totalRegistrations = (
    db.prepare("SELECT COUNT(*) as c FROM registrations WHERE status = 'confirmed'").get() as { c: number }
  ).c;
  const totalUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'visitor'").get() as { c: number }).c;
  const registrationsLast7Days = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM registrations WHERE status = 'confirmed' AND datetime(created_at) >= datetime('now', '-7 days')"
      )
      .get() as { c: number }
  ).c;

  const topEvents = db
    .prepare(
      `
      SELECT e.id, e.title, e.capacity,
        COUNT(r.id) AS booked_count
      FROM events e
      LEFT JOIN registrations r ON r.event_id = e.id AND r.status = 'confirmed'
      GROUP BY e.id
      ORDER BY booked_count DESC, e.starts_at ASC
      LIMIT 5
    `
    )
    .all() as Array<{ id: number; title: string; booked_count: number; capacity: number }>;

  const occupancy = db
    .prepare(
      `
      SELECT
        e.id, e.title, e.starts_at, e.capacity,
        COALESCE(SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END), 0) AS booked_count,
        (e.capacity - COALESCE(SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END), 0)) AS free_seats,
        CAST(ROUND(
          COALESCE(SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END), 0) * 100.0 / e.capacity
        ) AS INTEGER) AS occupancy_percent
      FROM events e
      LEFT JOIN registrations r ON r.event_id = e.id
      GROUP BY e.id
      ORDER BY occupancy_percent DESC, e.starts_at ASC
    `
    )
    .all() as unknown as EventStats[];

  return {
    totalEvents,
    totalRegistrations,
    totalUsers,
    registrationsLast7Days,
    topEvents: topEvents.map((r) => ({ ...r, booked_count: Number(r.booked_count) })),
    occupancy: occupancy.map((r) => ({
      ...r,
      booked_count: Number(r.booked_count),
      free_seats: Number(r.free_seats),
      occupancy_percent: Number(r.occupancy_percent),
    })),
  };
}
