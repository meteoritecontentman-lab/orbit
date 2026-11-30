import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { connectServer, connectSoloKey, getBackend, getMode, getServerUrl } from './lib/api';
import { isBlocked } from './lib/blocked';
import { toMessage } from './lib/errors';
import type { Backend, DeleteKind, PostType, ProfileData, Snapshot, TeacherData } from './lib/types';

interface StoreValue {
  snap: Snapshot | null;
  backend: Backend | null;
  booting: boolean;
  error: string | null;
  dismissError: () => void;
  refresh: () => Promise<void>;
  join: (first: string, last: string) => Promise<void>;
  teacherLogin: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  like: (postId: string) => Promise<void>;
  comment: (postId: string, text: string, parentId?: string | null) => Promise<void>;
  createPost: (text: string, type: PostType) => Promise<void>;
  sendDM: (to: string, text: string) => Promise<void>;
  refreshFeed: () => Promise<void>;
  loadProfile: (username: string) => Promise<ProfileData>;
  teacherData: TeacherData | null;
  loadTeacher: () => Promise<void>;
  setEnergy: (value: number) => Promise<void>;
  resetSession: (scope: 'activity' | 'all') => Promise<void>;
  clearFlag: (id: string, kind: 'comment' | 'dm') => Promise<void>;
  deleteEntry: (kind: DeleteKind, id: string) => Promise<void>;
  connect: (url: string) => Promise<void>;
  connectKey: (key: string) => Promise<void>;
  config: { url: string; mode: 'server' | 'local' | 'auto' };
}

const Ctx = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teacherData, setTeacherData] = useState<TeacherData | null>(null);
  const backendRef = useRef<Backend | null>(null);

  const refresh = useCallback(async () => {
    const b = backendRef.current;
    if (!b) return;
    try {
      const next = await b.state();
      setSnap(next);
      setError(null);
    } catch (err) {
      setError(toMessage(err));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const b = await getBackend();
        if (!alive) return;
        backendRef.current = b;
        setBackend(b);
        if (b) {
          const next = await b.state();
          if (!alive) return;
          setSnap(next);
        }
      } catch (err) {
        if (alive) setError(toMessage(err));
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Live updates: SSE when available, plus a slow poll as a safety net.
  const signedIn = Boolean(snap?.me);
  useEffect(() => {
    const b = backendRef.current;
    if (!b || !signedIn) return;
    const stop = b.subscribe(() => {
      void refresh();
    });
    const poll = window.setInterval(() => void refresh(), 7000);
    return () => {
      stop();
      window.clearInterval(poll);
    };
  }, [backend, signedIn, refresh]);

  const run = useCallback(
    async (fn: (b: Backend) => Promise<unknown>) => {
      const b = backendRef.current;
      if (!b) return;
      try {
        await fn(b);
        await refresh();
      } catch (err) {
        setError(toMessage(err));
      }
    },
    [refresh],
  );

  const join = useCallback(
    async (first: string, last: string) => {
      const b = backendRef.current;
      if (!b) throw new Error('Still connecting — try again.');
      await b.join(first, last);
      await refresh();
    },
    [refresh],
  );

  const teacherLogin = useCallback(
    async (password: string) => {
      const b = backendRef.current;
      if (!b) throw new Error('Still connecting — try again.');
      await b.teacherLogin(password);
      await refresh();
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    const b = backendRef.current;
    if (b) await b.logout();
    setTeacherData(null);
    await refresh();
  }, [refresh]);

  const loadTeacher = useCallback(async () => {
    const b = backendRef.current;
    if (!b) return;
    try {
      setTeacherData(await b.teacherOverview());
    } catch (err) {
      setError(toMessage(err));
    }
  }, []);

  const connect = useCallback(
    async (url: string) => {
      const next = await connectServer(url);
      backendRef.current = next;
      setBackend(next);
      setSnap(await next.state());
      setTeacherData(null);
    },
    [],
  );

  const connectKey = useCallback(async (key: string) => {
    const next = connectSoloKey(key);
    backendRef.current = next;
    setBackend(next);
    setSnap(await next.state());
    setTeacherData(null);
    setError(null);
  }, []);

  const like = useCallback((id: string) => run((b) => b.like(id)), [run]);

  /** These three can be rejected by moderation, so the UI needs the error. */
  const comment = useCallback(
    async (postId: string, text: string, parentId?: string | null) => {
      const b = backendRef.current;
      if (!b) return;
      try {
        await b.comment(postId, text, parentId ?? null);
        await refresh();
      } catch (err) {
        if (isBlocked(err)) throw err;
        setError(toMessage(err));
      }
    },
    [refresh],
  );

  const createPost = useCallback(
    async (text: string, type: PostType) => {
      const b = backendRef.current;
      if (!b) return;
      try {
        await b.createPost(text, type);
        await refresh();
      } catch (err) {
        if (isBlocked(err)) throw err;
        setError(toMessage(err));
      }
    },
    [refresh],
  );

  const sendDM = useCallback(
    async (to: string, text: string) => {
      const b = backendRef.current;
      if (!b) return;
      try {
        await b.sendDM(to, text);
        await refresh();
      } catch (err) {
        if (isBlocked(err)) throw err;
        setError(toMessage(err));
      }
    },
    [refresh],
  );
  const refreshFeed = useCallback(async () => {
    const b = backendRef.current;
    if (!b) return;
    // Background enrichment: a 429 (already refreshed) or a flaky AI call
    // should never show an error banner to the class.
    try {
      await b.refreshFeed();
      await refresh();
    } catch {
      /* silent by design */
    }
  }, [refresh]);

  const loadProfile = useCallback(async (username: string) => {
    const b = backendRef.current;
    if (!b) throw new Error('Not connected.');
    return b.profile(username);
  }, []);

  const setEnergy = useCallback(
    (v: number) =>
      run(async (b) => {
        await b.setEnergy(v);
        setTeacherData(await b.teacherOverview());
      }),
    [run],
  );

  const resetSession = useCallback(
    (scope: 'activity' | 'all') =>
      run(async (b) => {
        await b.reset(scope);
        setTeacherData(await b.teacherOverview());
      }),
    [run],
  );

  const clearFlag = useCallback(
    (id: string, kind: 'comment' | 'dm') =>
      run(async (b) => {
        await b.clearFlag(id, kind);
        setTeacherData(await b.teacherOverview());
      }),
    [run],
  );

  const deleteEntry = useCallback(
    async (kind: DeleteKind, id: string) => {
      const b = backendRef.current;
      if (!b) return;
      try {
        await b.deleteEntry(kind, id);
        await refresh();
        setTeacherData(await b.teacherOverview());
      } catch (err) {
        setError(toMessage(err));
      }
    },
    [refresh],
  );

  const dismissError = useCallback(() => setError(null), []);

  const value: StoreValue = {
    snap,
    backend,
    booting,
    error,
    dismissError,
    refresh,
    join,
    teacherLogin,
    logout,
    like,
    comment,
    createPost,
    sendDM,
    refreshFeed,
    loadProfile,
    teacherData,
    loadTeacher,
    setEnergy,
    resetSession,
    clearFlag,
    deleteEntry,
    connect,
    connectKey,
    config: { url: getServerUrl(), mode: getMode() },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
