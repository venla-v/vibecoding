/** Input validation for auth endpoints. */
import { badRequest } from '../errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 1024; // bound scrypt input size

export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') throw badRequest('email is required');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) throw badRequest('email is invalid');
  return email;
}

export function validateNewPassword(value: unknown, field = 'password'): string {
  if (typeof value !== 'string') throw badRequest(`${field} is required`);
  if (value.length < MIN_PASSWORD) throw badRequest(`${field} must be at least ${MIN_PASSWORD} characters`);
  if (value.length > MAX_PASSWORD) throw badRequest(`${field} is too long`);
  return value;
}

export function requireString(value: unknown, field: string, max = 4096): string {
  if (typeof value !== 'string' || value.length === 0) throw badRequest(`${field} is required`);
  if (value.length > max) throw badRequest(`${field} is too long`);
  return value;
}
