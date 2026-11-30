import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Flag,
  Flame,
  Gauge,
  Heart,
  Loader2,
  LogOut,
  MessageSquare,
  Radio,
  RefreshCw,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useStore } from '../store';
import { OrbitMark } from '../components/Shell';
import { Avatar, LiveDot } from '../components/Avatar';
import { EnergySparkline, phaseFor } from '../components/EnergyMeter';
import { toMessage } from '../lib/errors';
import { aiState, cn, clockTime, moraleLabel, timeAgo } from '../lib/utils';

type Tab = 'live' | 'students' | 'messages' | 'blocked';

export function Teacher() {
  const {
    snap,
    teacherLogin,
    logout,
    teacherData,
    loadTeacher,
    setEnergy,
    resetSession,
    clearFlag,
    deleteEntry,
    refresh,
  } = useStore();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('live');
  const [draft, setDraft] = useState(22);
  const [copied, setCopied] = useState(false);

  const isTeacher = snap?.role === 'teacher';

  useEffect(() => {
    if (!isTeacher) return;
    void loadTeacher();
    const timer = window.setInterval(() => {
      void loadTeacher();
      void refresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isTeacher, loadTeacher, refresh]);

  useEffect(() => {
    if (typeof teacherData?.energy === 'number') setDraft(teacherData.energy);
    else if (snap) setDraft(snap.energy);
  }, [teacherData?.energy, snap?.energy]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setLoginError(null);
    try {
      await teacherLogin(password);
      setPassword('');
    } catch (err) {
      setLoginError(toMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const activity = useMemo(() => {
    if (!teacherData) return [];
    const items = [
      ...teacherData.posts.map((p) => ({
        id: p.id,
        kind: 'post' as const,
        author: p.author,
        text: p.text,
        at: p.createdAt,
        flagged: false,
        extra: p.type,
      })),
      ...teacherData.comments.map((c) => ({
        id: c.id,
        kind: 'comment' as const,
        author: c.author,
        text: c.text,
        at: c.createdAt,
        flagged: c.flagged,
        extra: '',
      })),
      ...teacherData.dms.map((d) => ({
        id: d.id,
        kind: 'dm' as const,
        author: d.from,
        text: d.text,
        at: d.createdAt,
        flagged: Boolean(d.flagged),
        extra: `to ${d.to}`,
      })),
    ];
    return items.sort((a, b) => b.at - a.at).slice(0, 80);
  }, [teacherData]);

  const nameOf = (handle: string) => {
    const person = snap?.people[handle];
    if (!person) return handle.replace('@', '');
    return `${person.first} ${person.last}`.trim() || handle.replace('@', '');
  };

  if (!isTeacher) {
    return (
      <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-ink-950 px-4">
        <div className="pointer-events-none absolute -top-32 left-1/2 h-[380px] w-[380px] -translate-x-1/2 rounded-full bg-orbit/15 blur-[120px]" />
        <div className="relative w-full max-w-[380px]">
          <div className="flex items-center gap-2.5">
            <OrbitMark size={38} />
            <span className="font-display text-[24px] font-bold tracking-tight">orbit</span>
            <span className="chip ml-auto">
              <Shield className="h-3 w-3" /> staff
            </span>
          </div>

          <div className="card mt-5 p-5">
            <h1 className="font-display text-[18px] font-semibold">Teacher console</h1>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#8a8a9c]">
              Live view of every student, comment, and DM. Enter the classroom password to continue.
            </p>

            <form onSubmit={submit} className="mt-4 space-y-3">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="field"
                autoFocus
              />
              {loginError && (
                <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
                  {loginError}
                </p>
              )}
              <button type="submit" disabled={busy || !password} className="btn-primary w-full !py-3">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Unlock console <ArrowRight className="h-4 w-4" /></>}
              </button>
            </form>

            <p className="mt-3 text-[11px] leading-relaxed text-[#5f5f70]">
              Password is set with <code className="text-[#8a8a9c]">TEACHER_PASSWORD</code> in the server
              environment.
            </p>
          </div>

          <Link to="/" className="mt-4 block text-center text-[11.5px] text-[#5f5f70] hover:text-[#a9a9ba]">
            back to Orbit
          </Link>
        </div>
      </div>
    );
  }

  if (!teacherData) {
    return (
      <div className="grid min-h-dvh place-items-center bg-ink-950">
        <div className="flex items-center gap-2 text-[13px] text-[#6f6f81]">
          <Loader2 className="h-4 w-4 animate-spin" /> loading classroom…
        </div>
      </div>
    );
  }

  const phase = phaseFor(teacherData.energy);
  const shareUrl = `${window.location.origin}${window.location.pathname}`;

  function confirmDelete(kind: 'comment' | 'dm' | 'post' | 'blocked', id: string, label: string) {
    const extra =
      kind === 'comment' ? ' and every reply under it' : kind === 'post' ? ' and its whole thread' : '';
    if (window.confirm(`Permanently delete this ${label}${extra}? This cannot be undone.`)) {
      void deleteEntry(kind, id);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="min-h-dvh bg-ink-950">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-2.5">
          <OrbitMark size={28} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-[15px] font-bold leading-tight">Teacher console</span>
              <span className="chip !py-0.5 !text-[10px]">
                <LiveDot className="!h-1.5 !w-1.5" /> live
              </span>
            </div>
            <p className="hidden text-[10.5px] text-[#5f5f70] sm:block">
              {teacherData.stats.students} students · {teacherData.stats.comments} comments ·{' '}
              {teacherData.stats.dms} messages
            </p>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <span
              className={cn(
                'hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium sm:inline-flex',
                snap && aiState(snap.server).tone === 'rose' && 'border-rose-500/30 bg-rose-500/10 text-rose-300',
                snap && aiState(snap.server).tone === 'amber' && 'border-amber-400/25 bg-amber-400/[0.07] text-amber-300',
                snap && aiState(snap.server).tone === 'emerald' && 'border-white/[0.08] bg-white/[0.02] text-[#8a8a9c]',
              )}
              title={snap ? aiState(snap.server).detail : ''}
            >
              <Radio className="h-3 w-3" />
              {snap ? `${aiState(snap.server).label} · ${snap.server.model}` : 'connecting'}
            </span>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/');
              }}
              className="btn-ghost !px-3 !py-1.5 !text-[11.5px]"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] px-3 py-3 sm:px-4 sm:py-4">
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
          {/* left column */}
          <div className="space-y-3 sm:space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Students', value: teacherData.stats.students, icon: Users },
                { label: 'Comments', value: teacherData.stats.comments, icon: MessageSquare },
                { label: 'DMs', value: teacherData.stats.dms, icon: ArrowRight },
                {
                  label: 'Blocked',
                  value: teacherData.stats.blocked,
                  icon: Flag,
                  alert: teacherData.stats.blocked > 0,
                },
              ].map(({ label, value, icon: Icon, alert }) => (
                <div
                  key={label}
                  className={cn('card px-3.5 py-3', alert && 'border-rose-500/30 bg-rose-500/[0.06]')}
                >
                  <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6f6f81]">
                    <Icon className="h-3 w-3" /> {label}
                  </div>
                  <div className={cn('mt-1 font-display text-[24px] font-bold leading-none tabular-nums', alert && 'text-rose-300')}>
                    {value}
                  </div>
                </div>
              ))}
            </div>

            <div className="card p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6f6f81]">
                  <Gauge className="h-3.5 w-3.5" /> Crowd energy
                </div>
                <span className="text-[11px] font-semibold" style={{ color: phase.color }}>
                  {phase.label}
                </span>
              </div>

              <div className="mt-2 flex items-end gap-2">
                <span className="font-display text-[36px] font-bold leading-none tabular-nums">
                  {teacherData.energy}
                </span>
                <span className="pb-1 text-[11px] text-[#5f5f70]">/100</span>
              </div>

              <EnergySparkline history={teacherData.energyHistory} className="mt-1" />

              <input
                type="range"
                min={0}
                max={100}
                value={draft}
                onChange={(e) => setDraft(Number(e.target.value))}
                className="slider mt-3 w-full"
                aria-label="Set crowd energy"
              />
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDraft((v) => Math.max(0, v - 5))}
                  className="btn-ghost !px-2.5 !py-1.5 !text-[11.5px]"
                >
                  −5
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((v) => Math.min(100, v + 5))}
                  className="btn-ghost !px-2.5 !py-1.5 !text-[11.5px]"
                >
                  +5
                </button>
                <button
                  type="button"
                  onClick={() => void setEnergy(draft)}
                  disabled={draft === teacherData.energy}
                  className="btn-primary ml-auto !px-3 !py-1.5 !text-[11.5px]"
                >
                  Apply {draft !== teacherData.energy ? `→ ${draft}` : ''}
                </button>
              </div>

              <p className="mt-2.5 border-t border-white/[0.05] pt-2 text-[11px] leading-snug text-[#7c7c90]">
                {teacherData.lastReason}
              </p>
            </div>

            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6f6f81]">
                <Heart className="h-3.5 w-3.5" /> John's morale
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-[22px] font-bold leading-none tabular-nums">
                  {teacherData.morale}
                </span>
                <span className="text-[10px] text-[#5f5f70]">/100</span>
                <span
                  className="ml-auto text-[11px] font-semibold"
                  style={{ color: moraleLabel(teacherData.morale).color }}
                >
                  he's {moraleLabel(teacherData.morale).text}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink-600">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{
                    width: `${Math.max(2, teacherData.morale)}%`,
                    background: moraleLabel(teacherData.morale).color,
                  }}
                />
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-[#5f5f70]">
                Private DMs to @john_webber move this. The public feed doesn't.
              </p>
              <div className="mt-2 flex items-start gap-1.5 border-t border-white/[0.05] pt-2 text-[10.5px] leading-snug text-[#7c7c90]">
                <Flame className="mt-0.5 h-3 w-3 shrink-0 text-rose-400" />
                {teacherData.targets.length ? (
                  <span>
                    Noah turned on{' '}
                    <b className="text-rose-300">{teacherData.targets[0].name}</b> —{' '}
                    {teacherData.targets[0].heat}/3 pressure left
                  </span>
                ) : (
                  <span>Noah hasn't turned on anyone yet.</span>
                )}
              </div>
            </div>

            <div className="card p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6f6f81]">
                Class link
              </div>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-white/[0.06] bg-ink-900 px-2.5 py-2 text-[11px] text-[#a9a9ba]">
                  {shareUrl}
                </code>
                <button
                  type="button"
                  onClick={copyLink}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.08] text-[#a9a9ba] hover:bg-white/[0.06]"
                  aria-label="Copy class link"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-[#5f5f70]">
                Students open this link, enter their real name, and join the same room.
              </p>
              {snap?.server.mode === 'local' && (
                <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-200/90">
                  Solo mode: this browser has its own room. Other devices won't see it — connect a class
                  server to share this link.
                </p>
              )}

              <div className="mt-3 flex flex-col gap-2 border-t border-white/[0.05] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Clear every comment, DM and post? The roster stays.')) {
                      void resetSession('activity');
                    }
                  }}
                  className="btn-ghost !justify-start !px-3 !py-2 !text-[11.5px]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Clear class activity
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Reset the whole simulation, including every student account?')) {
                      void resetSession('all');
                    }
                  }}
                  className="btn-ghost !justify-start !border-rose-500/25 !px-3 !py-2 !text-[11.5px] !text-rose-300 hover:!bg-rose-500/10"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Reset everything
                </button>
              </div>
            </div>
          </div>

          {/* right column */}
          <div className="min-w-0">
            {snap && snap.server.mode === 'server' && (!snap.server.ai || snap.server.ok === false) && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] p-3 text-[12px] text-rose-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <p className="leading-snug">
                  <span className="font-semibold">
                    {snap.server.ai ? "The AI isn't responding." : 'No AI key on the server.'}
                  </span>{' '}
                  {snap.server.ai ? snap.server.error : 'Set DEEPSEEK_API_KEY in server/.env.'} The crowd is
                  using scripted replies until it recovers.
                </p>
              </div>
            )}

            <div className="mb-3 flex gap-1 overflow-x-auto rounded-xl border border-white/[0.06] bg-ink-900 p-1">
              {([
                { id: 'live', label: 'Live activity' },
                { id: 'students', label: 'Students' },
                { id: 'messages', label: 'Messages' },
                { id: 'blocked', label: `Blocked${teacherData.blocked.length ? ` (${teacherData.blocked.length})` : ''}` },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-semibold transition',
                    tab === t.id ? 'bg-white/[0.08] text-white' : 'text-[#6f6f81] hover:text-[#c9c9d6]',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'live' && (
              <div className="card divide-y divide-white/[0.05] overflow-hidden">
                {activity.map((a) => (
                  <div
                    key={`${a.kind}-${a.id}`}
                    className={cn('flex gap-2.5 px-3.5 py-2.5', a.flagged && 'bg-rose-500/[0.05]')}
                  >
                    <Avatar handle={a.author} person={snap?.people[a.author]} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-1.5">
                        <span className="text-[12.5px] font-semibold">{nameOf(a.author)}</span>
                        <span className="text-[10.5px] text-[#6f6f81]">{a.author}</span>
                        <span
                          className={cn(
                            'rounded px-1 py-0.5 text-[9.5px] font-bold uppercase tracking-wide',
                            a.kind === 'post' && 'bg-orbit/15 text-orbit-soft',
                            a.kind === 'comment' && 'bg-white/[0.06] text-[#a9a9ba]',
                            a.kind === 'dm' && 'bg-cyan-500/10 text-cyan-300',
                          )}
                        >
                          {a.kind === 'dm' ? 'dm' : a.kind}
                        </span>
                        {a.flagged && <Flag className="h-3 w-3 text-rose-400" />}
                        <span className="ml-auto shrink-0 text-[10px] tabular-nums text-[#4f4f5f]">
                          {timeAgo(a.at)}
                        </span>
                        <button
                          type="button"
                          onClick={() => confirmDelete(a.kind, a.id, a.kind)}
                          className="shrink-0 rounded p-1 text-[#4f4f5f] transition hover:bg-rose-500/10 hover:text-rose-300"
                          title="Delete permanently"
                          aria-label="Delete permanently"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-[#b6b6c6]">
                        {a.text}
                      </p>
                      {a.extra && a.kind === 'dm' && (
                        <p className="text-[10px] text-[#4f4f5f]">{a.extra}</p>
                      )}
                    </div>
                  </div>
                ))}
                {activity.length === 0 && (
                  <p className="px-4 py-10 text-center text-[12.5px] text-[#6f6f81]">No activity yet.</p>
                )}
              </div>
            )}

            {tab === 'students' && (
              <div className="card overflow-hidden">
                <div className="hidden grid-cols-[1fr_80px_80px_90px] items-center gap-2 border-b border-white/[0.06] px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-[#5f5f70] sm:grid">
                  <span>Student</span>
                  <span className="text-right">Comments</span>
                  <span className="text-right">DMs</span>
                  <span className="text-right">Joined</span>
                </div>
                {teacherData.students.map((s) => (
                  <div
                    key={s.username}
                    className="grid grid-cols-[1fr_auto] items-center gap-2 border-b border-white/[0.04] px-4 py-2.5 last:border-0 sm:grid-cols-[1fr_80px_80px_90px]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar handle={s.username} person={s} size={30} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-semibold">
                            {s.first} {s.last}
                          </span>
                          {teacherData.targets.some((t) => t.handle === s.username) && (
                            <span className="shrink-0 rounded bg-rose-500/15 px-1 py-0.5 text-[8.5px] font-bold uppercase tracking-wider text-rose-300">
                              targeted
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10.5px] text-[#6f6f81]">{s.username}</div>
                      </div>
                    </div>
                    <span className="hidden text-right text-[12px] tabular-nums text-[#c9c9d6] sm:block">
                      {s.comments}
                    </span>
                    <span className="hidden text-right text-[12px] tabular-nums text-[#c9c9d6] sm:block">
                      {s.dms}
                    </span>
                    <span className="text-right text-[10.5px] text-[#5f5f70] sm:text-[11px]">
                      {s.joinedAt ? timeAgo(s.joinedAt) : '—'}
                    </span>
                  </div>
                ))}
                {teacherData.students.length === 0 && (
                  <p className="px-4 py-10 text-center text-[12.5px] text-[#6f6f81]">
                    Nobody has joined yet.
                  </p>
                )}
              </div>
            )}

            {tab === 'messages' && (
              <div className="card divide-y divide-white/[0.05] overflow-hidden">
                {[...teacherData.dms]
                  .sort((a, b) => b.createdAt - a.createdAt)
                  .slice(0, 120)
                  .map((d) => (
                    <div
                      key={d.id}
                      className={cn('flex gap-2.5 px-3.5 py-2.5', d.flagged && 'bg-rose-500/[0.05]')}
                    >
                      <Avatar handle={d.from} person={snap?.people[d.from]} size={26} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-1.5">
                          <span className="text-[12px] font-semibold">{nameOf(d.from)}</span>
                          <ArrowRight className="h-3 w-3 text-[#4f4f5f]" />
                          <span className="text-[12px] font-semibold">{nameOf(d.to)}</span>
                          {d.ai && (
                            <span className="rounded bg-white/[0.06] px-1 py-0.5 text-[9px] font-bold uppercase text-[#8a8a9c]">
                              scripted
                            </span>
                          )}
                          <span className="ml-auto shrink-0 text-[10px] tabular-nums text-[#4f4f5f]">
                            {clockTime(d.createdAt)}
                          </span>
                          <button
                            type="button"
                            onClick={() => confirmDelete('dm', d.id, 'message')}
                            className="shrink-0 rounded p-1 text-[#4f4f5f] transition hover:bg-rose-500/10 hover:text-rose-300"
                            title="Delete permanently"
                            aria-label="Delete permanently"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-0.5 whitespace-pre-wrap text-[12.5px] leading-snug text-[#b6b6c6]">
                          {d.text}
                        </p>
                      </div>
                    </div>
                  ))}
                {teacherData.dms.length === 0 && (
                  <p className="px-4 py-10 text-center text-[12.5px] text-[#6f6f81]">No DMs yet.</p>
                )}
              </div>
            )}

            {tab === 'blocked' && (
              <div className="space-y-2.5">
                {teacherData.blocked.map((b) => (
                  <div key={b.id} className="card border-rose-500/25 bg-rose-500/[0.05] p-3.5">
                    <div className="flex items-center gap-2">
                      <Avatar handle={b.author} person={snap?.people[b.author]} size={28} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-semibold">
                          {b.name || nameOf(b.author)}
                        </div>
                        <div className="truncate text-[10.5px] text-[#8a8a9c]">
                          {b.context} · {timeAgo(b.at)} ago
                        </div>
                      </div>
                      <span className="rounded-md border border-rose-500/30 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-rose-300">
                        blocked
                      </span>
                    </div>
                    <p className="mt-2 rounded-lg bg-black/25 px-3 py-2 text-[13px] leading-snug text-rose-50/80 line-through decoration-rose-400/40">
                      {b.text}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
                          b.source === 'ai'
                            ? 'bg-orbit/15 text-orbit-soft'
                            : 'bg-white/[0.06] text-[#a9a9ba]',
                        )}
                      >
                        {b.source === 'ai' ? 'deepseek' : 'rules'}
                      </span>
                      <p className="text-[11px] leading-snug text-rose-200/70">{b.reason}</p>
                      <button
                        type="button"
                        onClick={() => confirmDelete('blocked', b.id, 'log entry')}
                        className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] px-2 py-1 text-[10.5px] font-semibold text-[#c9c9d6] transition hover:bg-rose-500/10 hover:text-rose-200"
                        title="Delete permanently"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                ))}
                {teacherData.blocked.length === 0 && (
                  <div className="card px-5 py-12 text-center">
                    <Shield className="mx-auto h-6 w-6 text-emerald-400/70" />
                    <p className="mt-2 text-[13px] font-semibold">Nothing blocked.</p>
                    <p className="mt-1 text-[11.5px] text-[#6f6f81]">
                      Messages that break the class line are stopped before anyone sees them, and they show
                      up here.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
