import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { getDb } from "../db/connection.js";
import * as eventsRepo from "../repositories/eventsRepo.js";
import * as categoriesRepo from "../repositories/categoriesRepo.js";
import * as venuesRepo from "../repositories/venuesRepo.js";
import * as registrationsRepo from "../repositories/registrationsRepo.js";
import * as settingsRepo from "../repositories/settingsRepo.js";
import * as statsRepo from "../repositories/statsRepo.js";
import * as authService from "../services/authService.js";
import * as eventService from "../services/eventService.js";
import { requireAuth, requireOrganizer } from "../middleware/auth.js";
import { upload, saveUploadedImage, deleteUploadedImage, isUploadError, uploadErrorMessage } from "../middleware/upload.js";

export const apiRouter = Router();

function ok<T>(res: Response, data: T, message?: string): void {
  res.json({ ok: true, data, ...(message ? { message } : {}) });
}
function bad(res: Response, status: number, error: string, code?: string): void {
  res.status(status).json({ ok: false, error, ...(code ? { code } : {}) });
}

// Wrap async/sync handlers to catch errors consistently.
const ah = (fn: (req: Request, res: Response, next: NextFunction) => unknown | Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

// ---------- Public / common ----------
apiRouter.get("/me", (req, res) => {
  ok(res, { user: req.currentUser ?? null, csrfToken: req.session.csrfToken ?? "" });
});

apiRouter.get("/settings", (_req, res) => {
  ok(res, settingsRepo.getAllSettings(getDb()));
});

apiRouter.get("/categories", (_req, res) => {
  ok(res, categoriesRepo.listCategories(getDb()));
});

apiRouter.get("/venues", (_req, res) => {
  ok(res, venuesRepo.listVenues(getDb()));
});

// ---------- Auth ----------
apiRouter.post("/auth/register", ah(async (req, res) => {
  const { name, email, password } = req.body ?? {};
  const result = authService.register(getDb(), { name, email, password });
  if (!result.ok) return bad(res, 400, result.error);
  req.session.userId = result.user.id;
  ok(res, { user: result.user }, "Аккаунт создан.");
}));

apiRouter.post("/auth/login", ah(async (req, res) => {
  const { email, password } = req.body ?? {};
  const result = authService.login(getDb(), { email, password });
  if (!result.ok) return bad(res, 400, result.error);
  req.session.userId = result.user.id;
  ok(res, { user: result.user }, "Вы вошли в систему.");
}));

apiRouter.post("/auth/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) return bad(res, 500, "Не удалось завершить сессию.");
    res.clearCookie("connect.sid");
    ok(res, { loggedOut: true });
  });
});

apiRouter.post("/auth/profile", requireAuth, ah(async (req, res) => {
  const { name, email, password } = req.body ?? {};
  const result = authService.updateUserProfile(getDb(), req.currentUser!.id, { name, email, password });
  if (!result.ok) return bad(res, 400, result.error);
  ok(res, { user: result.user }, "Профиль обновлён.");
}));

// ---------- Events (public) ----------
apiRouter.get("/events", (req, res) => {
  const { q, category, venue, date, sort, page, limit } = req.query;
  const data = eventsRepo.listEvents(getDb(), {
    q: typeof q === "string" ? q : undefined,
    category: typeof category === "string" ? category : undefined,
    venue: typeof venue === "string" ? venue : undefined,
    date: typeof date === "string" ? date : undefined,
    sort: typeof sort === "string" ? (sort as any) : undefined,
    page: typeof page === "string" ? Number(page) : undefined,
    limit: typeof limit === "string" ? Number(limit) : undefined,
  });
  ok(res, data);
});

apiRouter.get("/events/upcoming", (req, res) => {
  const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 6;
  ok(res, eventsRepo.listUpcoming(getDb(), limit));
});

apiRouter.get("/events/:slug", (req, res) => {
  const event = eventsRepo.getEventBySlug(getDb(), req.params.slug);
  if (!event) return bad(res, 404, "Мероприятие не найдено.", "NOT_FOUND");

  let myRegistration: { id: number; status: string } | null = null;
  if (req.currentUser) {
    myRegistration = registrationsRepo.getUserRegistrationForEvent(getDb(), req.currentUser.id, event.id);
  }
  ok(res, { event, myRegistration });
});

// ---------- Registrations (visitor) ----------
apiRouter.post("/events/:id/register", requireAuth, (req, res) => {
  const eventId = Number(req.params.id);
  if (!Number.isFinite(eventId)) return bad(res, 400, "Некорректный ID мероприятия.");

  const result = registrationsRepo.bookEvent(getDb(), req.currentUser!.id, eventId);
  if (!result.ok) {
    const status = result.code === "NOT_FOUND" ? 404 : 409;
    return bad(res, status, result.error, result.code);
  }

  const event = eventsRepo.getEventById(getDb(), eventId);
  ok(res, { registrationId: result.registrationId, event }, "Вы записаны на мероприятие.");
});

apiRouter.post("/registrations/:id/cancel", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID записи.");

  const result = registrationsRepo.cancelRegistration(getDb(), id, req.currentUser!.id, false);
  if (!result.ok) return bad(res, 400, result.error ?? "Не удалось отменить запись.");
  ok(res, { id }, "Запись отменена.");
});

apiRouter.get("/my/registrations", requireAuth, (req, res) => {
  const items = registrationsRepo.listUserRegistrations(getDb(), req.currentUser!.id);
  ok(res, items);
});

apiRouter.get("/my/upcoming", requireAuth, (req, res) => {
  const items = registrationsRepo.listUserUpcomingRegistrations(getDb(), req.currentUser!.id, 5);
  ok(res, items);
});

// ---------- Organizer: stats ----------
apiRouter.get("/admin/stats", requireOrganizer, (_req, res) => {
  ok(res, statsRepo.getDashboardStats(getDb()));
});

// ---------- Organizer: events ----------
apiRouter.get("/admin/events", requireOrganizer, (req, res) => {
  const { q, category, venue, date, sort, page, limit } = req.query;
  const data = eventsRepo.listEvents(getDb(), {
    q: typeof q === "string" ? q : undefined,
    category: typeof category === "string" ? category : undefined,
    venue: typeof venue === "string" ? venue : undefined,
    date: typeof date === "string" ? date : undefined,
    sort: typeof sort === "string" ? (sort as any) : "date_desc",
    page: typeof page === "string" ? Number(page) : 1,
    limit: typeof limit === "string" ? Number(limit) : 20,
  });
  ok(res, data);
});

apiRouter.post("/admin/events", requireOrganizer, upload.single("image"), (req, res) => {
  try {
    let imagePath: string | null = null;
    if (req.file) {
      const saved = saveUploadedImage(req.file);
      if (!saved.ok) return bad(res, 400, saved.error);
      imagePath = saved.imagePath;
    }

    const result = eventService.createEvent(getDb(), { ...req.body, image_path: imagePath });
    if (!result.ok) {
      if (imagePath) deleteUploadedImage(imagePath);
      return bad(res, 400, result.error, result.code);
    }
    ok(res, result.data, "Мероприятие создано.");
  } catch (err) {
    if (isUploadError(err)) return bad(res, 400, uploadErrorMessage(err));
    throw err;
  }
});

apiRouter.post("/admin/events/:id", requireOrganizer, upload.single("image"), (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID.");

    const existing = eventsRepo.getEventById(getDb(), id);
    if (!existing) return bad(res, 404, "Мероприятие не найдено.", "NOT_FOUND");

    let imagePath: string | null | undefined = undefined; // undefined = keep existing
    if (req.file) {
      const saved = saveUploadedImage(req.file);
      if (!saved.ok) return bad(res, 400, saved.error);
      imagePath = saved.imagePath;
    }
    // Allow explicit image removal
    if (req.body.remove_image === "true" && !req.file) {
      imagePath = null;
    }

    const result = eventService.updateEvent(getDb(), id, { ...req.body, image_path: imagePath });
    if (!result.ok) {
      // cleanup newly uploaded file if update failed
      if (req.file && imagePath) deleteUploadedImage(imagePath);
      return bad(res, 400, result.error, result.code);
    }

    // Delete old image if it was replaced or removed
    if (imagePath !== undefined && existing.image_path && existing.image_path !== imagePath) {
      deleteUploadedImage(existing.image_path);
    }

    ok(res, result.data, "Мероприятие обновлено.");
  } catch (err) {
    if (isUploadError(err)) return bad(res, 400, uploadErrorMessage(err));
    throw err;
  }
});

apiRouter.post("/admin/events/:id/delete", requireOrganizer, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID.");
  const result = eventService.removeEvent(getDb(), id);
  if (!result.ok) return bad(res, result.code === "NOT_FOUND" ? 404 : 400, result.error, result.code);
  deleteUploadedImage(result.data.image_path);
  ok(res, { id }, "Мероприятие удалено.");
});

// ---------- Organizer: registrations ----------
apiRouter.get("/admin/registrations", requireOrganizer, (req, res) => {
  const { q, eventId, date, page, limit } = req.query;
  const data = registrationsRepo.listRegistrationsForAdmin(getDb(), {
    q: typeof q === "string" ? q : undefined,
    eventId: typeof eventId === "string" && eventId ? Number(eventId) : undefined,
    date: typeof date === "string" ? date : undefined,
    page: typeof page === "string" ? Number(page) : undefined,
    limit: typeof limit === "string" ? Number(limit) : undefined,
  });
  ok(res, data);
});

apiRouter.post("/admin/registrations/:id/cancel", requireOrganizer, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID.");
  const result = registrationsRepo.cancelRegistration(getDb(), id, req.currentUser!.id, true);
  if (!result.ok) return bad(res, 400, result.error ?? "Не удалось отменить запись.");
  ok(res, { id }, "Запись отменена организатором.");
});

// ---------- Organizer: categories ----------
apiRouter.post("/admin/categories", requireOrganizer, (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  if (name.length < 2) return bad(res, 400, "Название категории слишком короткое.");
  try {
    const id = categoriesRepo.createCategory(getDb(), name);
    ok(res, { id, name }, "Категория добавлена.");
  } catch (e: any) {
    if (String(e?.message).includes("UNIQUE")) return bad(res, 409, "Такая категория уже существует.");
    throw e;
  }
});

apiRouter.post("/admin/categories/:id", requireOrganizer, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name ?? "").trim();
  if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID.");
  if (name.length < 2) return bad(res, 400, "Название категории слишком короткое.");
  try {
    const updated = categoriesRepo.updateCategory(getDb(), id, name);
    if (!updated) return bad(res, 404, "Категория не найдена.");
    ok(res, { id, name }, "Категория обновлена.");
  } catch (e: any) {
    if (String(e?.message).includes("UNIQUE")) return bad(res, 409, "Категория с таким названием уже существует.");
    throw e;
  }
});

apiRouter.post("/admin/categories/:id/delete", requireOrganizer, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID.");
  const result = categoriesRepo.deleteCategory(getDb(), id);
  if (!result.ok) return bad(res, 409, result.reason ?? "Не удалось удалить категорию.");
  ok(res, { id }, "Категория удалена.");
});

// ---------- Organizer: venues ----------
apiRouter.post("/admin/venues", requireOrganizer, (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  const city = String(req.body?.city ?? "").trim() || "Москва";
  const address = String(req.body?.address ?? "").trim();
  if (name.length < 2) return bad(res, 400, "Название площадки слишком короткое.");
  if (address.length < 3) return bad(res, 400, "Укажите адрес площадки.");
  const id = venuesRepo.createVenue(getDb(), { name, city, address });
  ok(res, { id }, "Площадка добавлена.");
});

apiRouter.post("/admin/venues/:id", requireOrganizer, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name ?? "").trim();
  const city = String(req.body?.city ?? "").trim() || "Москва";
  const address = String(req.body?.address ?? "").trim();
  if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID.");
  if (name.length < 2) return bad(res, 400, "Название площадки слишком короткое.");
  if (address.length < 3) return bad(res, 400, "Укажите адрес площадки.");
  const updated = venuesRepo.updateVenue(getDb(), id, { name, city, address });
  if (!updated) return bad(res, 404, "Площадка не найдена.");
  ok(res, { id }, "Площадка обновлена.");
});

apiRouter.post("/admin/venues/:id/delete", requireOrganizer, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) return bad(res, 400, "Некорректный ID.");
  const result = venuesRepo.deleteVenue(getDb(), id);
  if (!result.ok) return bad(res, 409, result.reason ?? "Не удалось удалить площадку.");
  ok(res, { id }, "Площадка удалена.");
});

// ---------- Organizer: settings (handy for change cards) ----------
apiRouter.post("/admin/settings", requireOrganizer, (req, res) => {
  const entries = req.body?.settings;
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
    return bad(res, 400, "Ожидается объект settings.");
  }
  const db = getDb();
  for (const [key, value] of Object.entries(entries as Record<string, unknown>)) {
    if (typeof key !== "string" || !/^[a-z0-9_.-]{1,64}$/i.test(key)) continue;
    if (typeof value !== "string") continue;
    settingsRepo.setSetting(db, key, value.slice(0, 500));
  }
  ok(res, settingsRepo.getAllSettings(db), "Настройки сохранены.");
});
