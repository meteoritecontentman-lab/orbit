import type { AdminStatus, Backend, PostType, ProfileData, Snapshot } from './types';
import { BlockedError } from './blocked';

export const TOKEN_KEY = 'orbit.token';
const ADMIN_KEY = 'orbit.admin';

export class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
    public status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const FRIENDLY: Record<string, string> = {
  join_required: 'Your session ended — join again.',
  post_not_found: 'That post is gone.',
  person_not_found: "That account doesn't exist.",
  not_found: 'Not found.',
  server_error: 'The class server hiccuped. Try again.',
};

function messageFor(data: any, status: number): string {
  const code = typeof data?.error === 'string' ? data.error : undefined;
  if (code && FRIENDLY[code]) return FRIENDLY[code];
  if (code && /\s/.test(code)) return code;
  if (status === 429) return 'Slow down a sec — try again in a minute.';
  if (status === 401) return 'Your session ended — join again.';
  if (status === 403) return "You don't have access to that.";
  return 'Something went wrong. Try again.';
}

export class RemoteBackend implements Backend {
  mode = 'server' as const;
  base: string;

  constructor(base: string) {
    this.base = base.replace(/\/+$/, '');
  }

  private get token() {
    return localStorage.getItem(TOKEN_KEY);
  }

  private url(path: string) {
    return `${this.base}${path}`;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('content-type', 'application/json');
    const token = this.token;
    if (token) headers.set('authorization', `Bearer ${token}`);

    let res: Response;
    try {
      res = await fetch(this.url(path), { ...init, headers });
    } catch {
      throw new ApiError("Can't reach the class server. Ask your teacher for the link.", 'offline');
    }

    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!res.ok) {
      if (res.status === 401) localStorage.removeItem(TOKEN_KEY);
      throw new ApiError(messageFor(data, res.status), data?.error, res.status);
    }
    return data as T;
  }

  state() {
    return this.request<Snapshot>('/api/state');
  }

  join(first: string, last: string) {
    return this.request<{ token: string; person: any }>('/api/join', {
      method: 'POST',
      body: JSON.stringify({ first, last }),
    }).then((res) => {
      localStorage.setItem(TOKEN_KEY, res.token);
      return res;
    });
  }

  async logout() {
    try {
      await this.request('/api/logout', { method: 'POST' });
    } catch {
      /* best effort */
    }
    localStorage.removeItem(TOKEN_KEY);
  }

  async like(postId: string) {
    await this.request(`/api/posts/${postId}/like`, { method: 'POST' });
  }

  async comment(postId: string, text: string, parentId?: string | null) {
    const res = await this.request<{ blocked?: boolean; reason?: string }>('/api/comments', {
      method: 'POST',
      body: JSON.stringify({ postId, text, parentId: parentId ?? null }),
    });
    if (res?.blocked) throw new BlockedError(res.reason || 'That message was blocked.');
  }

  async createPost(text: string, type: PostType) {
    const res = await this.request<{ blocked?: boolean; reason?: string }>('/api/posts', {
      method: 'POST',
      body: JSON.stringify({ text, type }),
    });
    if (res?.blocked) throw new BlockedError(res.reason || 'That message was blocked.');
  }

  async sendDM(to: string, text: string) {
    const res = await this.request<{ blocked?: boolean; reason?: string }>('/api/dms', {
      method: 'POST',
      body: JSON.stringify({ to, text }),
    });
    if (res?.blocked) throw new BlockedError(res.reason || 'That message was blocked.');
  }

  async refreshFeed() {
    await this.request('/api/feed/refresh', { method: 'POST' });
  }

  profile(username: string) {
    return this.request<ProfileData>(`/api/profile/${encodeURIComponent(username)}`);
  }

  subscribe(onChange: () => void): () => void {
    const token = this.token;
    const src = new EventSource(`${this.url('/api/stream')}${token ? `?token=${token}` : ''}`);
    src.onmessage = () => onChange();
    // EventSource reconnects on its own; errors are non-fatal.
    return () => src.close();
  }


  /* ── admin ── */

  private async adminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('content-type', 'application/json');
    const token = localStorage.getItem(ADMIN_KEY);
    if (token) headers.set('authorization', `Bearer ${token}`);

    let res: Response;
    try {
      res = await fetch(this.url(path), { ...init, headers });
    } catch {
      throw new ApiError("Can't reach the class server.", 'offline');
    }

    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      if (res.status === 401) localStorage.removeItem(ADMIN_KEY);
      throw new ApiError(messageFor(data, res.status), data?.error, res.status);
    }
    return data as T;
  }

  hasAdminSession() {
    try {
      return Boolean(localStorage.getItem(ADMIN_KEY));
    } catch {
      return false;
    }
  }

  async adminLogin(password: string) {
    const res = await this.adminRequest<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    localStorage.setItem(ADMIN_KEY, res.token);
  }

  async adminLogout() {
    try {
      await this.adminRequest('/api/admin/logout', { method: 'POST' });
    } catch {
      /* best effort */
    }
    localStorage.removeItem(ADMIN_KEY);
  }

  adminStatus() {
    return this.adminRequest<AdminStatus>('/api/admin/status');
  }

  async adminReset(scope: 'class' | 'posts') {
    await this.adminRequest('/api/admin/reset', { method: 'POST', body: JSON.stringify({ scope }) });
  }

  async adminEnergy(value: number) {
    await this.adminRequest('/api/admin/energy', { method: 'POST', body: JSON.stringify({ value }) });
  }

}
