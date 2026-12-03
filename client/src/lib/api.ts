import { getActiveKey } from './default-key';
import { createDirectProvider } from './direct-ai';
import { RemoteBackend } from './remote';
import { SoloBackend } from './solo';
import type { Backend } from './types';

const API_KEY = 'orbit.api';
const MODE_KEY = 'orbit.mode';
const DEEPSEEK_KEY = 'orbit.key';
const CUSTOM_KEY = 'orbit.key.custom';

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

/** A server typed in by the room's host wins; otherwise the deployed default. */
export function getServerUrl(): string {
  return getSavedServer() || ENV_URL;
}

export function getSavedKey(): string {
  try {
    return localStorage.getItem(DEEPSEEK_KEY) ?? '';
  } catch {
    return '';
  }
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
 * Choose a backend:
 *  1. Explicit class-server URL (or deployed default) — shared room.
 *  2. Same-origin API — shared room.
 *  3. Solo mode with the built-in or a user-saved DeepSeek key.
 *
 * We always have the built-in key, so this should not return null in normal
 * operation. The connect screen is removed; the app opens straight in.
 */
export async function getBackend(force = false): Promise<Backend | null> {
  if (cached && !force) return cached;

  const mode = getMode();
  if (mode !== 'local') {
    const server = getServerUrl();
    if (server) {
      cached = new RemoteBackend(server);
      return cached;
    }
    // Static hosting (GitHub Pages) never has an API on this origin, and a
    // failed probe just logs a noisy 404. Skip it there.
    const hostedStatic = /\.github\.io$/i.test(window.location.hostname);
    if (!hostedStatic && (await reachable(window.location.origin))) {
      cached = new RemoteBackend('');
      try {
        localStorage.setItem(MODE_KEY, 'server');
      } catch {
        /* ignore */
      }
      return cached;
    }
  }

  const key = getActiveKey();
  cached = new SoloBackend(createDirectProvider(key));
  return cached;
}

export async function connectServer(input: string): Promise<Backend> {
  const url = normalizeUrl(input);
  if (!url) throw new Error('Enter the class server address.');
  const ok = await reachable(url);
  if (!ok) throw new Error("Couldn't reach that server. Check the address and that the API is running.");
  localStorage.setItem(API_KEY, url);
  localStorage.setItem(MODE_KEY, 'server');
  const backend = await getBackend(true);
  if (!backend) throw new Error('Could not connect.');
  return backend;
}

/** Solo mode: real DeepSeek calls from this browser with your own key. */
export function connectSoloKey(key: string): Backend {
  const trimmed = key.trim();
  if (!/^sk-[a-zA-Z0-9]{20,}$/.test(trimmed)) {
    throw new Error('That does not look like a DeepSeek key (it starts with sk-).');
  }
  localStorage.setItem(DEEPSEEK_KEY, trimmed);
  localStorage.setItem(CUSTOM_KEY, '1');
  localStorage.setItem(MODE_KEY, 'local');
  localStorage.removeItem(API_KEY);
  return (cached = new SoloBackend(createDirectProvider(trimmed)));
}

/** Remove a user-saved key and fall back to the built-in key. */
export function forgetSoloKey() {
  localStorage.removeItem(DEEPSEEK_KEY);
  localStorage.removeItem(CUSTOM_KEY);
  localStorage.setItem(MODE_KEY, 'local');
  localStorage.removeItem(API_KEY);
  cached = null;
}

/**
 * Optional convenience: a link like
 *   https://…/#/?k=sk-...
 * stores the key in this browser and removes it from the address bar.
 * The key lives in the URL fragment, so it is never sent to the hosting
 * server — but it will be in browser history, so only use it on your own
 * machine and don't forward that exact link.
 */
export function consumeKeyFromUrl() {
  try {
    const hash = window.location.hash;
    const q = hash.indexOf('?');
    if (q < 0) return;
    const params = new URLSearchParams(hash.slice(q + 1));
    const key = params.get('k');
    if (!key || !/^sk-[a-zA-Z0-9]{20,}$/.test(key.trim())) return;

    localStorage.setItem(DEEPSEEK_KEY, key.trim());
    localStorage.setItem(CUSTOM_KEY, '1');
    localStorage.setItem(MODE_KEY, 'local');
    localStorage.removeItem(API_KEY);
    cached = null;

    params.delete('k');
    const rest = params.toString();
    const cleanHash = hash.slice(0, q) + (rest ? `?${rest}` : '');
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}${cleanHash}`,
    );
  } catch {
    /* ignore malformed links */
  }
}

export function resetBackendCache() {
  cached = null;
}
