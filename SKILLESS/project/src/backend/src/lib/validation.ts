import { HttpError, badRequest } from './errors.js';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 256;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function requireObject(body: unknown): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw badRequest('JSON object body required');
  return body as Record<string, unknown>;
}

export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') throw badRequest('email is required');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) throw badRequest('email is invalid');
  return email;
}

/** Password policy (NFR-19): 8..256 characters. */
export function validateNewPassword(value: unknown, field = 'password'): string {
  if (typeof value !== 'string') throw badRequest(`${field} is required`);
  if (value.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, 'weak_password', `${field} must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (value.length > MAX_PASSWORD_LENGTH) throw badRequest(`${field} must be at most ${MAX_PASSWORD_LENGTH} characters`);
  return value;
}

export function requireString(value: unknown, field: string, max = 4096): string {
  if (typeof value !== 'string' || value.length === 0) throw badRequest(`${field} is required`);
  if (value.length > max) throw badRequest(`${field} is too long`);
  return value;
}
