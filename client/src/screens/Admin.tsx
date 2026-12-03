import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CreditCard,
  Gauge,
  KeyRound,
  Loader2,
  LogOut,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import { useStore } from '../store';
import { OrbitMark } from '../components/Shell';
import { toMessage } from '../lib/errors';
import { phaseFor } from '../components/EnergyMeter';
import type { AdminStatus } from '../lib/types';

export function Admin() {
  const { backend } = useStore();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [draft, setDraft] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!backend) return;
    if (!backend.hasAdminSession()) {
      setAuthed(false);
      return;
    }
    try {
      const next = await backend.adminStatus();
      setStatus(next);
      setDraft(next.energy);
      setAuthed(true);
    } catch {
      setAuthed(false);
    }
  }, [backend]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!authed) return;
    const timer = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(timer);
  }, [authed, load]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (!backend || busy) return;
    setBusy('login');
    setError(null);
    try {
      await backend.adminLogin(password);
      setPassword('');
      await load();
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function signOut() {
    if (!backend) return;
    await backend.adminLogout();
    setAuthed(false);
    setStatus(null);
  }

  async function reset(scope: 'class' | 'posts') {
    if (!backend) return;
    const message =
      scope === 'class'
        ? 'Start a fresh class?\n\nEverything the class made is deleted. The starting posts come back and the meter goes to 0.'
        : 'Delete every post, comment and DM?\n\nThe feed will be empty and the meter goes to 0. Accounts stay.';
    if (!window.confirm(message)) return;
    setBusy(scope);
    try {
      await backend.adminReset(scope);
      await load();
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function applyEnergy() {
    if (!backend || !status || busy) return;
    setBusy('energy');
    try {
      await backend.adminEnergy(draft);
      await load();
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (!backend) {
    return (
      <div className="grid min-h-dvh place-items-center bg-ink-950 px-4">
        <div className="card max-w-[380px] p-5 text-center">
          <p className="font-display text-[16px] font-semibold">Nothing to administer yet.</p>
          <p className="mt-1 text-[12.5px] text-[#7c7c90]">
            Connect a class server or paste a key first, then come back to <code>/#/admin</code>.
          </p>
          <Link to="/" className="btn-primary mt-4 w-full">
            Back to Orbit <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    );
  }

  if (authed === null) {
    return (
      <div className="grid min-h-dvh place-items-center bg-ink-950">
        <Loader2 className="h-5 w-5 animate-spin text-[#6f6f81]" />
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-ink-950 px-4">
        <div className="pointer-events-none absolute -top-32 left-1/2 h-[380px] w-[380px] -translate-x-1/2 rounded-full bg-orbit/15 blur-[120px]" />
        <div className="relative w-full max-w-[380px]">
          <div className="flex items-center gap-2.5">
            <OrbitMark size={38} />
            <span className="font-display text-[24px] font-bold tracking-tight">orbit</span>
            <span className="chip ml-auto">
              <KeyRound className="h-3 w-3" /> admin
            </span>
          </div>

          <form onSubmit={signIn} className="card mt-5 p-5">
            <h1 className="font-display text-[18px] font-semibold">Your admin account</h1>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#8a8a9c]">
              Balance alerts, resets and the room's meter. No message content is shown here.
            </p>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Admin password"
              autoComplete="current-password"
              className="field mt-4"
              autoFocus
            />

            {error && (
              <p className="mt-3 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
                {error}
              </p>
            )}

            <button type="submit" disabled={!password || busy === 'login'} className="btn-primary mt-3 w-full !py-3">
              {busy === 'login' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Unlock'}
            </button>

            <p className="mt-3 text-[11px] leading-relaxed text-[#5f5f70]">
              Set with <code className="text-[#8a8a9c]">ADMIN_PASSWORD</code> on the server. In solo mode the
              password is <code className="text-[#8a8a9c]">orbit-admin</code>.
            </p>
          </form>

          <Link to="/" className="mt-4 block text-center text-[11.5px] text-[#5f5f70] hover:text-[#a9a9ba]">
            back to Orbit
          </Link>
        </div>
      </div>
    );
  }

  const balance = status?.balance;
  const empty = balance?.usd === 0 || (balance?.ok && !balance.available);
  const low = Boolean(balance?.low) || empty;
  const phase = phaseFor(status?.energy ?? 0);

  return (
    <div className="min-h-dvh bg-ink-950">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[900px] items-center gap-3 px-4 py-2.5">
          <OrbitMark size={28} />
          <div className="min-w-0">
            <div className="font-display text-[15px] font-bold leading-tight">Admin</div>
            <div className="hidden text-[10.5px] text-[#5f5f70] sm:block">
              controls only · no message reading
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link to="/" className="btn-ghost whitespace-nowrap !px-2.5 !py-1.5 !text-[11.5px]">
              <ArrowLeft className="h-3.5 w-3.5" /> Orbit
            </Link>
            <button
              type="button"
              onClick={signOut}
              className="btn-ghost whitespace-nowrap !px-2.5 !py-1.5 !text-[11.5px]"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[900px] space-y-3 px-3 py-4 sm:px-4">
        {error && (
          <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[12.5px] text-rose-200">
            {error}
          </div>
        )}

        {empty && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.08] p-4">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-rose-300">
              <CreditCard className="h-4 w-4" /> out of credit
            </div>
            <p className="mt-1.5 text-[13.5px] leading-snug text-rose-50">
              Your DeepSeek balance is {balance?.usd !== null && balance?.usd !== undefined ? `$${balance.usd.toFixed(2)}` : 'empty'}.
              The crowd stops answering when this hits zero.
            </p>
            <a
              href="https://platform.deepseek.com/top_up"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-rose-400"
            >
              Buy more credit <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        {!empty && low && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-400/[0.07] p-4">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <AlertTriangle className="h-4 w-4" /> balance running low
            </div>
            <p className="mt-1.5 text-[13.5px] leading-snug text-amber-50">
              DeepSeek is at ${balance?.usd?.toFixed(2)} — below your ${balance?.threshold.toFixed(0)} alert.
              Top up before class.
            </p>
            <a
              href="https://platform.deepseek.com/top_up"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[12px] font-semibold text-amber-950 hover:bg-amber-300"
            >
              Buy more credit <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        )}

        {status?.ai.ok === false && (
          <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] p-4">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-rose-300">
              <AlertTriangle className="h-4 w-4" /> last AI call failed
            </div>
            <p className="mt-1.5 break-words text-[12.5px] leading-snug text-rose-100/90">{status.ai.error}</p>
            {/402|balance|credit/i.test(status.ai.error ?? '') && (
              <p className="mt-1 text-[12px] text-rose-200/80">That usually means the balance is empty.</p>
            )}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6f6f81]">
              <CreditCard className="h-3.5 w-3.5" /> DeepSeek balance
            </div>
            <div className="mt-2 flex items-end gap-2">
              <span className="font-display text-[32px] font-bold leading-none tabular-nums">
                {balance?.usd !== null && balance?.usd !== undefined ? `$${balance.usd.toFixed(2)}` : '—'}
              </span>
              <span className="pb-1 text-[10.5px] text-[#5f5f70]">{balance?.currency ?? 'USD'}</span>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[#7c7c90]">
              {balance?.error
                ? `Couldn't check: ${balance.error}`
                : `Alerts below $${balance?.threshold?.toFixed(0) ?? 2}. Checked ${
                    balance?.checkedAt ? new Date(balance.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '—'
                  }.`}
            </p>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6f6f81]">
              <Users className="h-3.5 w-3.5" /> Room
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {[
                { label: 'students', value: status?.students ?? 0 },
                { label: 'posts', value: status?.posts ?? 0 },
                { label: 'comments', value: status?.comments ?? 0 },
                { label: 'DMs', value: status?.dms ?? 0 },
              ].map((s) => (
                <div key={s.label}>
                  <div className="font-display text-[19px] font-bold leading-none tabular-nums">{s.value}</div>
                  <div className="mt-0.5 text-[9.5px] uppercase tracking-wider text-[#5f5f70]">{s.label}</div>
                </div>
              ))}
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-[#5f5f70]">
              <Check className="h-3 w-3 text-emerald-400/70" /> Counts only — no names or message text.
            </p>
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6f6f81]">
              <Gauge className="h-3.5 w-3.5" /> Crowd energy
            </div>
            <span className="text-[11px] font-semibold" style={{ color: phase.color }}>
              {phase.label}
            </span>
          </div>
          <div className="mt-2 flex items-end gap-2">
            <span className="font-display text-[30px] font-bold leading-none tabular-nums">{draft}</span>
            <span className="pb-1 text-[10.5px] text-[#5f5f70]">/100</span>
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={() => setDraft(0)}
                className="btn-ghost !px-2.5 !py-1.5 !text-[11px]"
              >
                Zero
              </button>
              <button
                type="button"
                onClick={() => void applyEnergy()}
                disabled={busy === 'energy' || !status || draft === status.energy}
                className="btn-primary !px-3 !py-1.5 !text-[11px]"
              >
                {busy === 'energy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Apply'}
              </button>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={draft}
            onChange={(e) => setDraft(Number(e.target.value))}
            className="slider mt-3 w-full"
            aria-label="Set crowd energy"
          />
        </div>

        <div className="card p-4">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6f6f81]">
            <RotateCcw className="h-3.5 w-3.5" /> Reset for the next class
          </div>

          <div className="mt-3 space-y-2">
            <div className="flex flex-col gap-2 rounded-xl border border-white/[0.06] bg-ink-900 p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold">Start a new class</p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#7c7c90]">
                  Deletes everything the class made — accounts, comments, DMs — brings back the starting posts, meter to 0.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void reset('class')}
                disabled={busy !== null}
                className="btn-primary shrink-0 !px-3 !py-2 !text-[11.5px]"
              >
                {busy === 'class' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Reset everything'}
              </button>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-rose-500/20 bg-rose-500/[0.04] p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold">Wipe posts &amp; comments</p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#7c7c90]">
                  Empty board: no posts, comments or DMs. Accounts stay. Meter to 0.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void reset('posts')}
                disabled={busy !== null}
                className="btn-ghost shrink-0 !border-rose-500/25 !px-3 !py-2 !text-[11.5px] !text-rose-300 hover:!bg-rose-500/10"
              >
                {busy === 'posts' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" /> Wipe content
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="mt-3 text-[10.5px] leading-relaxed text-[#5f5f70]">
            Both are permanent. In solo mode this affects only this browser.
          </p>
        </div>
      </div>
    </div>
  );
}
