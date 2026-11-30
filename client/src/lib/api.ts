import { LocalBackend } from './local';
import { RemoteBackend } from './remote';
import type { Backend } from './types';

const API_KEY = 'orbit.api';
const MODE_KEY = 'orbit.mode';

/** Build-time default, e.g. VITE_API_URL=https://orbit-api.onrender.com */
const ENV_URL = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '') || '';

let cached: Backend | null = null;

export function getSavedServer(): string {
  try {
    return localStorage.getItem(API_KEY) ?? '';
  } catch {
    return '';
  }
}

/** A server typed in by the teacher wins; otherwise the deployed default. */
export function getServerUrl(): string {
  return getSavedServer() || ENV_URL;
}

export function getMode(): 'server' | 'local' | 'auto' {
  try {
    const mode = localStorage.getItem(MODE_KEY);
    if (mode === 'local' || mode === 'server') return mode;
  } catch {
    /* ignore */
  }
  return ENV_URL ? 'server' : 'auto';
}

export function normalizeUrl(input: string): string {
  let url = input.trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+$/, '');
}

async function reachable(base: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api/health`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data?.ok);
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Which backend are we talking to?
 *  1. An explicit class-server URL (teacher connected one) — always honoured.
 *  2. An explicit choice of offline demo.
 *  3. Otherwise auto-detect: same origin /api → server, else offline demo.
 */
export async function getBackend(force = false): Promise<Backend> {
  if (cached && !force) return cached;

  // 1. An explicit "offline demo" choice wins over everything.
  if (getMode() === 'local') {
    cached = new LocalBackend();
    return cached;
  }

  // 2. Teacher-entered server, or the build-time default.
  const server = getServerUrl();
  if (server) {
    cached = new RemoteBackend(server);
    return cached;
  }

  // 3. Auto-detect: same origin /api → server, else offline demo.
  const ok = await reachable(window.location.origin);
  cached = ok ? new RemoteBackend('') : new LocalBackend();
  try {
    localStorage.setItem(MODE_KEY, cached.mode);
  } catch {
    /* ignore */
  }
  return cached;
}

export async function connectServer(input: string): Promise<Backend> {
  const url = normalizeUrl(input);
  if (!url) throw new Error('Enter the class server address.');
  const ok = await reachable(url);
  if (!ok) throw new Error("Couldn't reach that server. Check the address and that the API is running.");
  localStorage.setItem(API_KEY, url);
  localStorage.setItem(MODE_KEY, 'server');
  return getBackend(true);
}

export function useOfflineDemo(): Backend {
  localStorage.removeItem(API_KEY);
  localStorage.setItem(MODE_KEY, 'local');
  cached = null;
  const backend = new LocalBackend();
  cached = backend;
  return backend;
}

export function useAutoDetect() {
  localStorage.removeItem(API_KEY);
  localStorage.removeItem(MODE_KEY);
  cached = null;
}

export function resetBackendCache() {
  cached = null;
}
