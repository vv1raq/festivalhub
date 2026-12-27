import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import type { Request } from "express";
import { config } from "../config/index.js";

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.upload.maxFileSizeBytes },
});

function detectImageType(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF????WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function extForMime(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    default:
      return ".bin";
  }
}

export type SaveImageResult =
  | { ok: true; imagePath: string; filename: string }
  | { ok: false; error: string };

export function saveUploadedImage(file: Express.Multer.File | undefined): SaveImageResult {
  if (!file) return { ok: false, error: "Файл изображения не загружен." };

  const realMime = detectImageType(file.buffer);
  if (!realMime || !config.upload.allowedMimeTypes.includes(realMime)) {
    return { ok: false, error: "Недопустимый формат файла. Разрешены только JPEG, PNG и WebP." };
  }

  // Also sanity-check reported mime/ext (defense in depth)
  const reportedExt = path.extname(file.originalname).toLowerCase();
  if (reportedExt && !(config.upload.allowedExtensions as readonly string[]).includes(reportedExt)) {
    // Not fatal by itself if magic bytes are ok; we normalize by real type.
  }

  fs.mkdirSync(config.uploadsDir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${extForMime(realMime)}`;
  const fullPath = path.join(config.uploadsDir, name);
  fs.writeFileSync(fullPath, file.buffer);

  return { ok: true, imagePath: `/uploads/${name}`, filename: name };
}

export function deleteUploadedImage(imagePath: string | null | undefined): void {
  if (!imagePath) return;
  // Only delete files inside our uploads dir and with safe name
  const normalized = imagePath.replace(/\\/g, "/");
  if (!normalized.startsWith("/uploads/")) return;
  const filename = path.basename(normalized);
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return;
  const fullPath = path.join(config.uploadsDir, filename);
  try {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    // best-effort cleanup
  }
}

export function isUploadError(err: unknown): err is multer.MulterError {
  return err instanceof multer.MulterError;
}

export function uploadErrorMessage(err: multer.MulterError): string {
  if (err.code === "LIMIT_FILE_SIZE") return "Файл слишком большой. Максимальный размер — 2 МБ.";
  return "Ошибка загрузки файла.";
}
