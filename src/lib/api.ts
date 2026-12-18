import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';

const NATIVE_SESSION_TOKEN_KEY = 'gm_native_session_token';
const RAW_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

let inMemoryBearerToken: string | null = null;

export function resolveNativeApiBaseUrl(): string {
  if (RAW_API_BASE_URL) {
    try {
      const parsed = new URL(RAW_API_BASE_URL);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin + parsed.pathname.replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed VITE_API_BASE_URL
    }
  }
  return '';
}

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  const normalizedPath = url.startsWith('/') ? url : `/${url}`;
  const isNativeBundledOrigin =
    isNativeCapacitorApp() &&
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:');

  if (isNativeBundledOrigin) {
    return `${resolveNativeApiBaseUrl()}${normalizedPath}`;
  }
  return normalizedPath;
}

export async function hydrateNativeBearerToken(): Promise<string | null> {
  if (!isNativeCapacitorApp()) {
    return inMemoryBearerToken;
  }
  try {
    const { value } = await Preferences.get({ key: NATIVE_SESSION_TOKEN_KEY });
    inMemoryBearerToken = value || null;
    return inMemoryBearerToken;
  } catch {
    return inMemoryBearerToken;
  }
}

export function setInMemoryBearerToken(token: string | null): void {
  inMemoryBearerToken = token;
  if (isNativeCapacitorApp()) {
    if (token) {
      void Preferences.set({ key: NATIVE_SESSION_TOKEN_KEY, value: token }).catch(() => {});
    } else {
      void Preferences.remove({ key: NATIVE_SESSION_TOKEN_KEY }).catch(() => {});
    }
  }
}

export function getInMemoryBearerToken(): string | null {
  return inMemoryBearerToken;
}

function buildAuthHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }
  return headers;
}

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const targetUrl = resolveApiUrl(url);
  const headers = buildAuthHeaders(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(targetUrl, {
    ...init,
    headers,
    credentials: 'include',
  });

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (contentType.includes('application/json')) {
      const errBody = await response.json().catch(() => null);
      if (errBody && typeof errBody.error === 'string') {
        message = errBody.error;
      }
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }

  if (contentType.includes('text/html')) {
    throw new Error('Server returned an HTML page instead of JSON API data.');
  }

  return (await response.text()) as unknown as T;
}

export async function fetchAuthenticatedBlobUrl(url: string, signal?: AbortSignal): Promise<string> {
  const targetUrl = resolveApiUrl(url);
  const headers = buildAuthHeaders();
  const response = await fetch(targetUrl, {
    headers,
    credentials: 'include',
    signal,
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch protected asset (${response.status})`);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode downloaded file.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read downloaded blob.'));
    reader.readAsDataURL(blob);
  });
}

export async function downloadAuthenticatedFile(url: string, fallbackFilename: string): Promise<void> {
  const targetUrl = resolveApiUrl(url);
  const headers = buildAuthHeaders();
  const response = await fetch(targetUrl, {
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    const contentType = response.headers.get('content-type') || '';
    let message = `Download failed (${response.status})`;
    if (contentType.includes('application/json')) {
      const body = await response.json().catch(() => null);
      if (body && typeof body.error === 'string') {
        message = body.error;
      }
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] || fallbackFilename;

  if (isNativeCapacitorApp()) {
    const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '_') || 'download.dat';
    const base64Data = await blobToBase64(blob);
    const saved = await Filesystem.writeFile({
      path: safeFilename,
      data: base64Data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: safeFilename,
      url: saved.uri,
      dialogTitle: safeFilename,
    });
    return;
  }

  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

export async function openExternalUrl(rawUrl: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return;
  }
  if (isNativeCapacitorApp()) {
    await Browser.open({ url: parsed.toString() });
  }
}
