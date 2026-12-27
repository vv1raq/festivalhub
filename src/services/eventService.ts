import type { DatabaseSync } from "node:sqlite";
import slugify from "slugify";
import * as eventsRepo from "../repositories/eventsRepo.js";
import * as categoriesRepo from "../repositories/categoriesRepo.js";
import * as venuesRepo from "../repositories/venuesRepo.js";
import type { EventWithDetails } from "../types/index.js";

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export interface EventInput {
  category_id: unknown;
  venue_id: unknown;
  title: unknown;
  description: unknown;
  starts_at: unknown;
  ends_at: unknown;
  capacity: unknown;
  image_path?: string | null;
}

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
function asInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.floor(n) : NaN;
}

function makeSlug(title: string): string {
  const base = slugify(title, { lower: true, strict: true, locale: "ru" });
  return base || `event-${Date.now()}`;
}

function ensureUniqueSlug(db: DatabaseSync, base: string, excludeId?: number): string {
  let slug = base;
  let n = 2;
  while (eventsRepo.slugExists(db, slug, excludeId)) {
    slug = `${base}-${n++}`;
  }
  return slug;
}

function isValidDateTime(value: string): boolean {
  // Accept "YYYY-MM-DDTHH:MM" or "YYYY-MM-DD HH:MM" or with seconds
  const normalized = value.replace("T", " ");
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(normalized) && !Number.isNaN(Date.parse(normalized.replace(" ", "T")));
}

function normalizeDateTime(value: string): string {
  const normalized = value.replace("T", " ").trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(normalized)) return `${normalized}:00`;
  return normalized;
}

function validate(db: DatabaseSync, input: EventInput, existingId?: number): ServiceResult<Omit<import("../types/index.js").EventRow, "id" | "created_at" | "slug"> & { slug: string }> {
  const title = asString(input.title);
  const description = asString(input.description);
  const starts_at_raw = asString(input.starts_at);
  const ends_at_raw = asString(input.ends_at);
  const category_id = asInt(input.category_id);
  const venue_id = asInt(input.venue_id);
  const capacity = asInt(input.capacity);

  if (title.length < 3) return { ok: false, error: "Название должно быть не короче 3 символов." };
  if (title.length > 160) return { ok: false, error: "Название слишком длинное (максимум 160 символов)." };
  if (description.length < 10) return { ok: false, error: "Описание должно быть не короче 10 символов." };
  if (!Number.isFinite(category_id) || category_id <= 0) return { ok: false, error: "Выберите категорию." };
  if (!Number.isFinite(venue_id) || venue_id <= 0) return { ok: false, error: "Выберите площадку." };
  if (!Number.isFinite(capacity) || capacity < 1) return { ok: false, error: "Вместимость должна быть положительным числом." };
  if (capacity > 100000) return { ok: false, error: "Слишком большая вместимость." };
  if (!isValidDateTime(starts_at_raw)) return { ok: false, error: "Укажите корректную дату и время начала." };
  if (!isValidDateTime(ends_at_raw)) return { ok: false, error: "Укажите корректную дату и время окончания." };

  const starts_at = normalizeDateTime(starts_at_raw);
  const ends_at = normalizeDateTime(ends_at_raw);
  if (new Date(ends_at.replace(" ", "T")) < new Date(starts_at.replace(" ", "T"))) {
    return { ok: false, error: "Окончание не может быть раньше начала." };
  }

  const category = categoriesRepo.getCategoryById(db, category_id);
  if (!category) return { ok: false, error: "Категория не найдена." };
  const venue = venuesRepo.getVenueById(db, venue_id);
  if (!venue) return { ok: false, error: "Площадка не найдена." };

  if (existingId) {
    const existing = eventsRepo.getEventById(db, existingId);
    if (!existing) return { ok: false, error: "Мероприятие не найдено.", code: "NOT_FOUND" };
    if (capacity < existing.booked_count) {
      return {
        ok: false,
        error: `Нельзя установить вместимость ${capacity}: уже записано участников — ${existing.booked_count}.`,
      };
    }
  }

  const baseSlug = makeSlug(title);
  const slug = ensureUniqueSlug(db, baseSlug, existingId);

  return {
    ok: true,
    data: {
      category_id,
      venue_id,
      title,
      slug,
      description,
      starts_at,
      ends_at,
      capacity,
      image_path: input.image_path ?? null,
    },
  };
}

export function createEvent(db: DatabaseSync, input: EventInput): ServiceResult<EventWithDetails> {
  const validated = validate(db, input);
  if (!validated.ok) return validated;
  const id = eventsRepo.createEvent(db, validated.data);
  const event = eventsRepo.getEventById(db, id)!;
  return { ok: true, data: event };
}

export function updateEvent(db: DatabaseSync, id: number, input: EventInput): ServiceResult<EventWithDetails> {
  const existing = eventsRepo.getEventById(db, id);
  if (!existing) return { ok: false, error: "Мероприятие не найдено.", code: "NOT_FOUND" };

  // If no new image was uploaded, keep existing one.
  const payload = { ...input, image_path: input.image_path === undefined ? existing.image_path : input.image_path };
  const validated = validate(db, payload, id);
  if (!validated.ok) return validated;

  // Keep slug stable on update unless title changed to empty? we regenerate on title change but ensure unique excluding self.
  // Actually better keep old slug if title unchanged to avoid breaking links.
  const slug = asString(input.title) === existing.title ? existing.slug : validated.data.slug;
  eventsRepo.updateEvent(db, id, { ...validated.data, slug });
  const event = eventsRepo.getEventById(db, id)!;
  return { ok: true, data: event };
}

export function removeEvent(db: DatabaseSync, id: number): ServiceResult<{ id: number; image_path: string | null }> {
  const existing = eventsRepo.getEventById(db, id);
  if (!existing) return { ok: false, error: "Мероприятие не найдено.", code: "NOT_FOUND" };
  eventsRepo.deleteEvent(db, id);
  return { ok: true, data: { id, image_path: existing.image_path } };
}
