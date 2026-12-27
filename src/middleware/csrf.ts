import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

export function ensureCsrfToken(req: Request, _res: Response, next: NextFunction): void {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  }
  next();
}

export function verifyCsrf(req: Request, res: Response, next: NextFunction): void {
  // Safe methods don't need CSRF
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return next();
  }

  const sessionToken = req.session?.csrfToken;
  const headerToken = req.get("x-csrf-token");
  const bodyToken = (req.body && typeof req.body === "object" ? (req.body._csrf as string) : undefined);
  const token = headerToken || bodyToken;

  if (!sessionToken || !token || token.length !== sessionToken.length) {
    res.status(403).json({ ok: false, error: "Недействительный CSRF-токен. Обновите страницу и попробуйте снова.", code: "CSRF" });
    return;
  }

  try {
    const ok = crypto.timingSafeEqual(Buffer.from(sessionToken), Buffer.from(token));
    if (!ok) {
      res.status(403).json({ ok: false, error: "Недействительный CSRF-токен. Обновите страницу и попробуйте снова.", code: "CSRF" });
      return;
    }
  } catch {
    res.status(403).json({ ok: false, error: "Недействительный CSRF-токен.", code: "CSRF" });
    return;
  }
  next();
}
