import crypto from 'crypto';
import type { Request } from 'express';

const SESSION_SECRET =
  process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !password) return false;
  try {
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split(':');
      if (parts.length !== 3) return false;
      const [, salt, hexKey] = parts;
      const expected = Buffer.from(hexKey, 'hex');
      const actual = crypto.scryptSync(password, salt, 64);
      if (expected.length !== actual.length) return false;
      return crypto.timingSafeEqual(expected, actual);
    }
    if (storedHash.includes(':')) {
      const [salt, hexKey] = storedHash.split(':');
      const expected = Buffer.from(hexKey, 'hex');
      const actual = crypto.scryptSync(password, salt, 64);
      if (expected.length !== actual.length) return false;
      return crypto.timingSafeEqual(expected, actual);
    }
    return false;
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSignedSessionToken(payload: {
  sid: string;
  uid: number;
  tv: number;
  exp: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifySignedSessionToken(
  token: string,
): { sid: string; uid: number; tv: number; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(body)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (
      !parsed ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.uid !== 'number' ||
      typeof parsed.tv !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractRequestIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function isSameOriginOrXhr(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (!origin) return true; // non-browser / direct API client or same-origin without Origin header
  try {
    const url = new URL(origin);
    return Boolean(host && url.host === host);
  } catch {
    return false;
  }
}

export type ParsedUploadedImage =
  | {
      ok: true;
      mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
      buffer: Buffer;
      base64: string;
      sizeBytes: number;
    }
  | { ok: false; error: string };

export function parseAndValidateUploadedImageDataUrl(
  dataUrl: unknown,
  maxBytes = 2 * 1024 * 1024,
): ParsedUploadedImage {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return { ok: false, error: 'Invalid image format. Only JPG, PNG, and WebP are allowed.' };
  }
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) {
    return { ok: false, error: 'Unsupported or malformed image data URL.' };
  }
  const rawMime = match[1].toLowerCase();
  const base64 = match[2];
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: 'Empty image payload.' };
  }
  if (buffer.length > maxBytes) {
    return { ok: false, error: `Image size exceeds maximum allowed limit (${Math.round(maxBytes / 1024)} KB).` };
  }

  // Magic-byte verification to block spoofed extensions/HTML/SVG
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';

  if (isJpeg && (rawMime === 'image/jpeg' || rawMime === 'image/jpg')) {
    return { ok: true, mimeType: 'image/jpeg', buffer, base64, sizeBytes: buffer.length };
  }
  if (isPng && rawMime === 'image/png') {
    return { ok: true, mimeType: 'image/png', buffer, base64, sizeBytes: buffer.length };
  }
  if (isWebp && rawMime === 'image/webp') {
    return { ok: true, mimeType: 'image/webp', buffer, base64, sizeBytes: buffer.length };
  }
  return { ok: false, error: 'Image magic bytes do not match declared MIME type (JPG/PNG/WebP required).' };
}

export function parsePositiveInt(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

export function sanitizeExternalOrRelativeUrl(raw: unknown, maxLen = 500): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeNotificationPrefs(
  raw: unknown,
  current?: { emailAlerts?: boolean; expiryReminders?: boolean; bookingAlerts?: boolean; systemUpdates?: boolean },
): { emailAlerts: boolean; expiryReminders: boolean; bookingAlerts: boolean; systemUpdates: boolean } {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const base = {
    emailAlerts: current?.emailAlerts !== false,
    expiryReminders: current?.expiryReminders !== false,
    bookingAlerts: current?.bookingAlerts !== false,
    systemUpdates: current?.systemUpdates !== false,
  };
  return {
    emailAlerts: typeof src['emailAlerts'] === 'boolean' ? src['emailAlerts'] : base.emailAlerts,
    expiryReminders: typeof src['expiryReminders'] === 'boolean' ? src['expiryReminders'] : base.expiryReminders,
    bookingAlerts: typeof src['bookingAlerts'] === 'boolean' ? src['bookingAlerts'] : base.bookingAlerts,
    systemUpdates: typeof src['systemUpdates'] === 'boolean' ? src['systemUpdates'] : base.systemUpdates,
  };
}

interface LoginRateBucket {
  failures: number;
  firstFailureAt: number;
  blockedUntil: number;
}

const LOGIN_RATE_BUCKETS = new Map<string, LoginRateBucket>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = LOGIN_RATE_BUCKETS.get(key);
  if (!bucket) return { allowed: true, retryAfterSec: 0 };
  if (bucket.blockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000)) };
  }
  if (now - bucket.firstFailureAt > RATE_WINDOW_MS) {
    LOGIN_RATE_BUCKETS.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const bucket = LOGIN_RATE_BUCKETS.get(key);
  if (!bucket || now - bucket.firstFailureAt > RATE_WINDOW_MS) {
    LOGIN_RATE_BUCKETS.set(key, { failures: 1, firstFailureAt: now, blockedUntil: 0 });
    return;
  }
  bucket.failures += 1;
  if (bucket.failures >= MAX_FAILURES) {
    bucket.blockedUntil = now + LOCKOUT_MS;
  }
}

export function clearLoginRateLimit(key: string): void {
  LOGIN_RATE_BUCKETS.delete(key);
}

