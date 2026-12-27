export type Role = "visitor" | "organizer";

export interface User {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: Role;
  created_at: string;
}

export interface SafeUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
}

export interface Venue {
  id: number;
  name: string;
  city: string;
  address: string;
}

export interface EventRow {
  id: number;
  category_id: number;
  venue_id: number;
  title: string;
  slug: string;
  description: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  image_path: string | null;
  created_at: string;
}

export interface EventWithDetails extends EventRow {
  category_name: string;
  category_slug: string;
  venue_name: string;
  venue_city: string;
  venue_address: string;
  booked_count: number;
  free_seats: number;
  occupancy_percent: number;
}

export interface RegistrationRow {
  id: number;
  user_id: number;
  event_id: number;
  status: "confirmed" | "cancelled";
  created_at: string;
}

export interface RegistrationWithEvent extends RegistrationRow {
  event_title: string;
  event_slug: string;
  starts_at: string;
  ends_at: string;
  venue_name: string;
  image_path: string | null;
}

export interface RegistrationWithUser extends RegistrationRow {
  user_name: string;
  user_email: string;
  event_title: string;
  starts_at: string;
}

export interface EventFilters {
  q?: string;
  category?: string; // slug
  venue?: string; // id as string
  date?: string; // YYYY-MM-DD
  sort?: "date_asc" | "date_desc" | "title_asc" | "seats_desc";
  page?: number;
  limit?: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type ApiOk<T> = { ok: true; data: T; message?: string };
export type ApiErr = { ok: false; error: string; code?: string; details?: unknown };
export type ApiResponse<T> = ApiOk<T> | ApiErr;
