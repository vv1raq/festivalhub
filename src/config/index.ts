import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..", "..");

export const config = {
  port: Number(process.env.PORT) || 3000,
  rootDir,
  dbPath: process.env.DB_PATH || path.join(rootDir, "data", "festival-hub.db"),
  uploadsDir: process.env.UPLOADS_DIR || path.join(rootDir, "uploads"),
  publicDir: path.join(rootDir, "src", "public"),
  templatesDir: path.join(rootDir, "src", "templates"),
  upload: {
    maxFileSizeBytes: 2 * 1024 * 1024, // 2 MB
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] as const,
    allowedExtensions: [".jpg", ".jpeg", ".png", ".webp"] as const,
  },
  organizer: {
    // Simple panel password for demo/v2. In real app this would be auth with sessions.
    password: process.env.ORGANIZER_PASSWORD || "festival2026",
  },
} as const;

export type Config = typeof config;
