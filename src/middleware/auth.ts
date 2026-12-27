import type { Request, Response, NextFunction } from "express";
import { getDb } from "../db/connection.js";
import { findById, toSafeUser } from "../repositories/usersRepo.js";
import type { SafeUser } from "../types/index.js";

declare module "express-session" {
  interface SessionData {
    userId?: number;
    csrfToken?: string;
  }
}

declare global {
  namespace Express {
    interface Request {
      currentUser?: SafeUser | null;
    }
  }
}

export function attachUser(req: Request, _res: Response, next: NextFunction): void {
  const userId = req.session?.userId;
  if (!userId) {
    req.currentUser = null;
    return next();
  }
  const user = findById(getDb(), userId);
  req.currentUser = user ? toSafeUser(user) : null;
  if (!user) {
    // stale session
    req.session.userId = undefined;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.currentUser) {
    res.status(401).json({ ok: false, error: "Нужно войти в аккаунт.", code: "UNAUTHORIZED" });
    return;
  }
  next();
}

export function requireOrganizer(req: Request, res: Response, next: NextFunction): void {
  if (!req.currentUser) {
    res.status(401).json({ ok: false, error: "Нужно войти в аккаунт.", code: "UNAUTHORIZED" });
    return;
  }
  if (req.currentUser.role !== "organizer") {
    res.status(403).json({ ok: false, error: "Доступ запрещён: нужна роль организатора.", code: "FORBIDDEN" });
    return;
  }
  next();
}

export function requireOrganizerPage(req: Request, res: Response, next: NextFunction): void {
  if (!req.currentUser) {
    res.redirect("/login?next=/organizer");
    return;
  }
  if (req.currentUser.role !== "organizer") {
    res.status(403).send("Доступ запрещён");
    return;
  }
  next();
}
