import type { CSSProperties } from 'react';
import type { ServerInfo } from './types';

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

export function timeAgo(ts: number): string {
  const seconds = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 45) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604_800) return `${Math.floor(seconds / 86_400)}d`;
  return `${Math.floor(seconds / 604_800)}w`;
}

export function clockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace('.0', '')}k`;
  return `${(n / 1_000_000).toFixed(1).replace('.0', '')}m`;
}

export function initials(first?: string, last?: string, handle?: string): string {
  if (first) {
    const a = first.trim()[0] ?? '';
    const b = (last ?? '').trim()[0] ?? '';
    return (a + b || a || '?').toUpperCase();
  }
  const clean = (handle ?? '?').replace('@', '').replace(/[._\d]+/g, ' ').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0]?.slice(0, 2) ?? '?').toUpperCase();
}

const AVATAR_PAIRS: [string, string][] = [
  ['#8b5cf6', '#22d3ee'],
  ['#f472b6', '#fb923c'],
  ['#34d399', '#3b82f6'],
  ['#fbbf24', '#f472b6'],
  ['#60a5fa', '#a78bfa'],
  ['#f87171', '#fbbf24'],
  ['#2dd4bf', '#818cf8'],
  ['#c084fc', '#fb7185'],
];

export function paletteFor(handle: string): [string, string] {
  let sum = 0;
  for (let i = 0; i < handle.length; i += 1) sum = (sum + handle.charCodeAt(i) * (i + 7)) % 9973;
  return AVATAR_PAIRS[sum % AVATAR_PAIRS.length];
}

export function avatarStyle(handle: string): CSSProperties {
  const [a, b] = paletteFor(handle);
  return { backgroundImage: `linear-gradient(140deg, ${a}, ${b})` };
}

/** Deterministic pseudo-duration for video/stream thumbnails. */
export function fakeDuration(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  const seconds = 8 + (hash % 172);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** John's private mood — narrative, not a score. */
export function moraleLabel(morale: number): { text: string; color: string } {
  if (morale < 30) return { text: 'having a rough week', color: '#fb7185' };
  if (morale < 55) return { text: 'keeping it together', color: '#fbbf24' };
  if (morale < 75) return { text: 'doing a bit better', color: '#a3e635' };
  return { text: 'genuinely good lately', color: '#34d399' };
}

/** One readable answer to "is the AI actually running?". */
export function aiState(server: ServerInfo): {
  label: string;
  tone: 'emerald' | 'amber' | 'rose';
  detail: string;
} {
  if (server.mode === 'local') {
    if (server.ok === false) {
      return { label: 'solo error', tone: 'rose', detail: server.error || 'The last DeepSeek call failed.' };
    }
    return {
      label: 'solo',
      tone: 'emerald',
      detail: 'Real DeepSeek calls from this browser (single device).',
    };
  }
  if (!server.ai) {
    return { label: 'ai off', tone: 'amber', detail: 'No DEEPSEEK_API_KEY on the server.' };
  }
  if (server.ok === false) {
    return { label: 'ai error', tone: 'rose', detail: server.error || 'The last AI call failed.' };
  }
  return { label: 'live', tone: 'emerald', detail: `AI connected · ${server.model}` };
}
