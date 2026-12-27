import express from "express";
import session from "express-session";
import path from "node:path";
import fs from "node:fs";
import { config } from "./config/index.js";
import { initDb } from "./db/connection.js";
import { migrate } from "./db/migrate.js";
import { seed } from "./db/seed.js";
import { attachUser } from "./middleware/auth.js";
import { ensureCsrfToken, verifyCsrf } from "./middleware/csrf.js";
import { apiRouter } from "./routes/api.js";
import { pagesRouter } from "./routes/pages.js";
import { isUploadError, uploadErrorMessage } from "./middleware/upload.js";

async function main() {
  // Ensure runtime dirs exist
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  fs.mkdirSync(config.uploadsDir, { recursive: true });

  // DB init
  const db = initDb();
  migrate(db);
  seed(db);

  const app = express();
  app.disable("x-powered-by");

  // Behind a proxy (optional) trust first proxy when deployed.
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

  app.use(express.json({ limit: "256kb" }));
  app.use(express.urlencoded({ extended: false }));

  app.use(
    session({
      name: "festivalhub.sid",
      secret: process.env.SESSION_SECRET || "festival-hub-dev-secret-change-me",
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
      },
    })
  );

  app.use(ensureCsrfToken);
  app.use(attachUser);

  // Static files
  app.use("/public", express.static(config.publicDir, { etag: true, maxAge: "1h" }));
  app.use("/uploads", express.static(config.uploadsDir, { etag: true, maxAge: "7d" }));

  // API (CSRF-protected for mutating methods)
  app.use("/api", verifyCsrf, apiRouter);

  // Pages
  app.use("/", pagesRouter);

  // Error handler
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (isUploadError(err)) {
      return res.status(400).json({ ok: false, error: uploadErrorMessage(err), code: "UPLOAD_ERROR" });
    }
    console.error("[server error]", err);
    if (res.headersSent) return;
    res.status(500).json({ ok: false, error: "Внутренняя ошибка сервера. Попробуйте позже.", code: "INTERNAL_ERROR" });
  });

  app.listen(config.port, () => {
    console.log(`FESTIVAL HUB v2 running at http://localhost:${config.port}`);
    console.log(`Organizer demo login: organizer@festivalhub.ru / Admin123!`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
