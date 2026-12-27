import { Router } from "express";
import type { Request, Response } from "express";
import { renderTemplate } from "../lib/render.js";
import { getDb } from "../db/connection.js";
import { getAllSettings } from "../repositories/settingsRepo.js";
import { requireOrganizerPage } from "../middleware/auth.js";

export const pagesRouter = Router();

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function page(name: string, title: string) {
  return (req: Request, res: Response) => {
    const settings = getAllSettings(getDb());
    const user = req.currentUser ?? null;
    const html = renderTemplate(name, {
      title: escapeHtml(title),
      csrfToken: req.session.csrfToken ?? "",
      userJson: JSON.stringify(user).replace(/</g, "\\u003c"),
      settingsJson: JSON.stringify(settings).replace(/</g, "\\u003c"),
      festivalName: escapeHtml(settings.festival_name ?? "FESTIVAL HUB"),
      festivalDates: escapeHtml(settings.festival_dates ?? ""),
      festivalCity: escapeHtml(settings.festival_city ?? ""),
    });
    res.type("html").send(html);
  };
}

pagesRouter.get("/", page("index.html", "Афиша — FESTIVAL HUB"));
pagesRouter.get("/events/:slug", page("event.html", "Мероприятие — FESTIVAL HUB"));
pagesRouter.get("/login", page("login.html", "Вход — FESTIVAL HUB"));
pagesRouter.get("/register", page("register.html", "Регистрация — FESTIVAL HUB"));
pagesRouter.get("/account", page("account.html", "Мой кабинет — FESTIVAL HUB"));
pagesRouter.get("/organizer", requireOrganizerPage, page("organizer.html", "Панель организатора — FESTIVAL HUB"));

// Friendly 404 for unknown pages
pagesRouter.use((_req: Request, res: Response) => {
  res.status(404).type("html").send(renderTemplate("404.html", {
    title: "Страница не найдена — FESTIVAL HUB",
    csrfToken: "",
    userJson: "null",
    settingsJson: "{}",
    festivalName: "FESTIVAL HUB",
    festivalDates: "",
    festivalCity: "",
  }));
});
