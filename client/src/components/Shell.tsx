import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Flame,
  Home,
  LogOut,
  MessageCircle,
  Plus,
  Shield,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useStore } from '../store';
import { aiState, cn, formatCount } from '../lib/utils';
import { Avatar, LiveDot } from './Avatar';
import { EnergyCard, EnergyMini, EnergyPill } from './EnergyMeter';
import { Composer } from './Composer';

export function OrbitMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden>
      <defs>
        <linearGradient id="omark" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#a78bfa" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="#0f0f17" />
      <circle cx="32" cy="32" r="7.5" fill="url(#omark)" />
      <ellipse
        cx="32"
        cy="32"
        rx="21"
        ry="8.5"
        transform="rotate(-28 32 32)"
        stroke="#a78bfa"
        strokeWidth="2.6"
        opacity=".9"
      />
      <ellipse cx="32" cy="32" rx="21" ry="8.5" transform="rotate(28 32 32)" stroke="#22d3ee" strokeWidth="1.6" opacity=".5" />
    </svg>
  );
}

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/dm', label: 'Messages', icon: MessageCircle, end: false },
  { to: '/me', label: 'Profile', icon: User, end: false },
];

export function Shell({ children }: { children: ReactNode }) {
  const { snap, error, dismissError, logout, createPost, goOffline, config } = useStore();
  const [composeOpen, setComposeOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setComposeOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!composeOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setComposeOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [composeOpen]);

  const me = snap!.me!;
  const people = snap!.people;

  const trending = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of snap!.comments) counts[c.author] = (counts[c.author] || 0) + 1;
    return Object.values(people)
      .filter((p) => p.kind === 'cast')
      .sort((a, b) => (counts[b.username] || 0) - (counts[a.username] || 0))
      .slice(0, 4)
      .map((p) => ({ ...p, count: counts[p.username] || 0 }));
  }, [people, snap]);

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <div className="min-h-dvh bg-ink-950">
      <div className="mx-auto flex w-full max-w-[1280px]">
        {/* ── desktop rail ── */}
        <aside className="sticky top-0 hidden h-dvh w-[78px] shrink-0 flex-col border-r border-white/[0.06] px-3 py-5 md:flex lg:w-[248px]">
          <Link to="/" className="mb-7 flex items-center gap-2.5 px-1">
            <OrbitMark size={34} />
            <span className="hidden font-display text-[22px] font-bold tracking-tight lg:block">orbit</span>
          </Link>

          <nav className="space-y-1">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] font-semibold transition',
                    isActive
                      ? 'bg-white/[0.07] text-white'
                      : 'text-[#8a8a9c] hover:bg-white/[0.04] hover:text-[#d6d6e2]',
                  )
                }
              >
                <Icon className="h-[21px] w-[21px]" strokeWidth={2} />
                <span className="hidden lg:block">{label}</span>
              </NavLink>
            ))}

            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] font-semibold text-[#8a8a9c] transition hover:bg-white/[0.04] hover:text-[#d6d6e2]"
            >
              <Plus className="h-[21px] w-[21px]" strokeWidth={2} />
              <span className="hidden lg:block">Create</span>
            </button>

            <Link
              to="/teacher"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] font-semibold text-[#8a8a9c] transition hover:bg-white/[0.04] hover:text-[#d6d6e2]"
            >
              <Shield className="h-[21px] w-[21px]" strokeWidth={2} />
              <span className="hidden lg:block">Teacher</span>
            </Link>
          </nav>

          <button type="button" onClick={() => setComposeOpen(true)} className="btn-primary mt-4 hidden lg:inline-flex">
            <Plus className="h-4 w-4" /> New post
          </button>

          <div className="mt-auto space-y-3">
            <div className="hidden lg:block">
              <EnergyMini energy={snap!.energy} />
            </div>
            <div className="flex items-center gap-2 rounded-xl px-1 py-1.5">
              <Link to="/me" className="shrink-0">
                <Avatar handle={me.username} person={me} size={36} />
              </Link>
              <div className="hidden min-w-0 flex-1 lg:block">
                <div className="truncate text-[13px] font-semibold">{me.first}</div>
                <div className="truncate text-[11px] text-[#6f6f81]">{me.username}</div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="hidden rounded-lg p-2 text-[#6f6f81] transition hover:bg-white/[0.05] hover:text-white lg:block"
                aria-label="Leave"
                title="Leave"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* ── main column ── */}
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-ink-950/85 px-4 py-2.5 backdrop-blur-xl md:hidden">
            <Link to="/" className="flex items-center gap-2">
              <OrbitMark size={28} />
              <span className="font-display text-[19px] font-bold tracking-tight">orbit</span>
              {snap!.server.mode === 'local' && (
                <span
                  className="rounded-md border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300"
                  title="Offline demo: replies are pre-written, not AI"
                >
                  demo
                </span>
              )}
            </Link>
            <div className="flex items-center gap-2">
              <EnergyPill energy={snap!.energy} />
              <Link to="/me" aria-label="Your profile">
                <Avatar handle={me.username} person={me} size={30} />
              </Link>
            </div>
          </header>

          {error && (
            <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.08] p-3 text-[12.5px] text-rose-200 md:mx-5">
              <span className="mt-0.5">⚠</span>
              <p className="flex-1 leading-snug">{error}</p>
              {config.mode === 'server' && (
                <button
                  type="button"
                  onClick={async () => {
                    await goOffline();
                    navigate('/');
                  }}
                  className="shrink-0 rounded-lg border border-rose-400/30 px-2 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/10"
                >
                  Use demo
                </button>
              )}
              <button type="button" onClick={dismissError} className="shrink-0 rounded-lg p-1 hover:bg-white/5" aria-label="Dismiss">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <main className="mx-auto w-full max-w-[660px] pb-28 md:pb-12">{children}</main>
        </div>

        {/* ── right rail ── */}
        <aside className="sticky top-0 hidden h-dvh w-[336px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-white/[0.06] px-5 py-5 xl:flex">
          <EnergyCard energy={snap!.energy} reason={snap!.lastReason} />

          <div className="card p-4">
            <div className="mb-3 flex items-center gap-2 text-[12.5px] font-semibold text-[#d6d6e2]">
              <Flame className="h-4 w-4 text-orange-400" />
              In the room
            </div>
            <div className="space-y-1">
              {trending.map((p) => (
                <Link
                  key={p.username}
                  to={`/u/${encodeURIComponent(p.username)}`}
                  className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition hover:bg-white/[0.04]"
                >
                  <Avatar handle={p.username} person={p} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] font-semibold">{p.username}</div>
                    <div className="truncate text-[11px] text-[#6f6f81]">
                      {formatCount(p.count)} comments
                    </div>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#4f4f5f]" />
                </Link>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#d6d6e2]">
              <Sparkles className="h-4 w-4 text-orbit-soft" />
              This is a simulation
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-[#7c7c90]">
              Orbit is a fake app built for a class discussion about cyberbullying. The crowd only moves when
              someone gives them a better reason to.
            </p>
          </div>

          <div
            className="flex items-center gap-2 px-1 text-[11px]"
            title={aiState(snap!.server).detail}
          >
            <LiveDot
              className={aiState(snap!.server).tone === 'emerald' ? '' : 'opacity-60'}
            />
            <span
              className={cn(
                aiState(snap!.server).tone === 'rose' && 'text-rose-400',
                aiState(snap!.server).tone === 'amber' && 'text-amber-400/80',
                aiState(snap!.server).tone === 'emerald' && 'text-[#4f4f5f]',
              )}
            >
              {aiState(snap!.server).tone === 'emerald'
                ? `live · ${snap!.server.model}`
                : aiState(snap!.server).tone === 'rose'
                  ? 'ai error — scripted replies'
                  : aiState(snap!.server).label === 'demo'
                    ? 'offline demo — scripted replies'
                    : 'ai off — scripted replies'}
            </span>
          </div>
        </aside>
      </div>

      {/* ── bottom nav ── */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.07] bg-ink-950/92 backdrop-blur-xl md:hidden">
        <div className="safe-b mx-auto grid max-w-[520px] grid-cols-4 items-center px-2 pt-1.5">
          {NAV.slice(0, 2).map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold transition',
                  isActive ? 'text-white' : 'text-[#6f6f81]',
                )
              }
            >
              <Icon className="h-[22px] w-[22px]" strokeWidth={2} />
              {label}
            </NavLink>
          ))}

          <button
            type="button"
            onClick={() => setComposeOpen(true)}
            className="mx-auto -mt-3 grid h-12 w-12 place-items-center rounded-full bg-gradient-to-br from-orbit to-orbit-deep text-white shadow-glow transition active:scale-95"
            aria-label="New post"
          >
            <Plus className="h-6 w-6" strokeWidth={2.5} />
          </button>

          <NavLink
            to="/me"
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10px] font-semibold transition',
                isActive ? 'text-white' : 'text-[#6f6f81]',
              )
            }
          >
            <User className="h-[22px] w-[22px]" strokeWidth={2} />
            Profile
          </NavLink>
        </div>
      </nav>

      {/* ── compose sheet ── */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setComposeOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-[560px] animate-fade-up rounded-t-3xl border border-white/[0.08] bg-ink-850 p-4 shadow-lift sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-[16px] font-semibold">New post</h2>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="rounded-lg p-1.5 text-[#8a8a9c] hover:bg-white/[0.06] hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <Composer autoFocus compact onSubmit={createPost} onDone={() => setComposeOpen(false)} me={me} />
            <p className="mt-3 px-1 text-[11px] text-[#5f5f70]">
              Posting as <span className="font-semibold text-[#a9a9ba]">{me.first} {me.last}</span> ·{' '}
              {me.username}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
