import type { DatabaseSync } from "node:sqlite";
import { findByEmail, createUser, toSafeUser, updateProfile, updatePasswordHash, findById } from "../repositories/usersRepo.js";
import { hashPassword, verifyPassword } from "./password.js";
import type { SafeUser } from "../types/index.js";

export type AuthResult =
  | { ok: true; user: SafeUser }
  | { ok: false; error: string; field?: string };

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function register(
  db: DatabaseSync,
  input: { name: string; email: string; password: string }
): AuthResult {
  const name = (input.name || "").trim();
  const email = (input.email || "").trim().toLowerCase();
  const password = input.password || "";

  if (name.length < 2) return { ok: false, error: "Имя должно быть не короче 2 символов.", field: "name" };
  if (!isValidEmail(email)) return { ok: false, error: "Введите корректный e-mail.", field: "email" };
  if (password.length < 6) return { ok: false, error: "Пароль должен быть не короче 6 символов.", field: "password" };

  const existing = findByEmail(db, email);
  if (existing) return { ok: false, error: "Пользователь с таким e-mail уже зарегистрирован.", field: "email" };

  const id = createUser(db, { name, email, password_hash: hashPassword(password), role: "visitor" });
  const user = findById(db, id)!;
  return { ok: true, user: toSafeUser(user) };
}

export function login(
  db: DatabaseSync,
  input: { email: string; password: string }
): AuthResult {
  const email = (input.email || "").trim().toLowerCase();
  const password = input.password || "";

  if (!email || !password) return { ok: false, error: "Введите e-mail и пароль." };

  const user = findByEmail(db, email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return { ok: false, error: "Неверный e-mail или пароль." };
  }
  return { ok: true, user: toSafeUser(user) };
}

export function updateUserProfile(
  db: DatabaseSync,
  userId: number,
  input: { name: string; email: string; password?: string }
): AuthResult {
  const name = (input.name || "").trim();
  const email = (input.email || "").trim().toLowerCase();

  if (name.length < 2) return { ok: false, error: "Имя должно быть не короче 2 символов.", field: "name" };
  if (!isValidEmail(email)) return { ok: false, error: "Введите корректный e-mail.", field: "email" };

  const existing = findByEmail(db, email);
  if (existing && existing.id !== userId) {
    return { ok: false, error: "Этот e-mail уже используется другим аккаунтом.", field: "email" };
  }

  updateProfile(db, userId, { name, email });
  if (input.password && input.password.trim()) {
    if (input.password.trim().length < 6) {
      return { ok: false, error: "Новый пароль должен быть не короче 6 символов.", field: "password" };
    }
    updatePasswordHash(db, userId, hashPassword(input.password.trim()));
  }

  const user = findById(db, userId)!;
  return { ok: true, user: toSafeUser(user) };
}
