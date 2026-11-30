import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2, PlugZap, Shield, Wifi, WifiOff } from 'lucide-react';
import { useStore } from '../store';
import { OrbitMark } from '../components/Shell';
import { toMessage } from '../lib/errors';
import { aiState, cn } from '../lib/utils';

export function Join() {
  const { snap, join, backend, config, connect, goOffline } = useStore();
  const navigate = useNavigate();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [serverOpen, setServerOpen] = useState(false);
  const [serverUrl, setServerUrl] = useState(config.url);
  const [serverBusy, setServerBusy] = useState(false);
  const [serverMsg, setServerMsg] = useState<string | null>(null);

  const isLocal = backend?.mode === 'local';
  const aiOn = snap?.server.ai ?? false;
  const ai = snap ? aiState(snap.server) : null;
  const aiBroken = ai?.tone === 'rose';

  const valid = first.trim().length >= 2 && last.trim().length >= 1;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await join(first.trim(), last.trim());
    } catch (err) {
      setError(toMessage(err));
      setBusy(false);
    }
  }

  async function connectServer(e: React.FormEvent) {
    e.preventDefault();
    setServerBusy(true);
    setServerMsg(null);
    try {
      await connect(serverUrl);
      setServerMsg('Connected.');
      setServerOpen(false);
    } catch (err) {
      setServerMsg(toMessage(err));
    } finally {
      setServerBusy(false);
    }
  }

  return (
    <div className="relative min-h-dvh overflow-hidden bg-ink-950">
      <div className="pointer-events-none absolute -left-32 -top-40 h-[420px] w-[420px] rounded-full bg-orbit/20 blur-[120px]" />
      <div className="pointer-events-none absolute -right-24 top-1/3 h-[360px] w-[360px] rounded-full bg-cyan-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute inset-0 grain opacity-30" />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[1080px] flex-col justify-center px-5 py-10 lg:grid lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:gap-16 lg:px-10">
        <div className="mb-8 lg:mb-0">
          <div className="flex items-center gap-3">
            <OrbitMark size={44} />
            <span className="font-display text-[30px] font-bold tracking-tight">orbit</span>
          </div>

          <h1 className="mt-7 max-w-[15ch] font-display text-[38px] font-bold leading-[1.05] tracking-tight text-balance sm:text-[46px]">
            Your class,
            <br />
            in orbit.
          </h1>
          <p className="mt-4 max-w-[42ch] text-[14.5px] leading-relaxed text-[#8a8a9c]">
            A closed social feed for one classroom. Post, reply, and DM — and watch how the room decides who
            it stands with.
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            <span className="chip">
              <Shield className="h-3 w-3" /> teacher monitored
            </span>
            <span className="chip">
              {isLocal ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
              {isLocal ? 'offline demo' : 'class server'}
            </span>
            <span
              className={cn('chip', aiBroken && '!border-rose-500/30 !bg-rose-500/10 !text-rose-300')}
              title={ai?.detail}
            >
              {isLocal ? 'scripted crowd' : aiBroken ? 'AI error' : aiOn ? 'AI crowd on' : 'scripted crowd'}
            </span>
          </div>
        </div>

        <div className="w-full max-w-[420px]">
          <div className="card p-5 shadow-lift">
            <h2 className="font-display text-[18px] font-semibold">Join the class</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#8a8a9c]">
              Use your <span className="font-semibold text-[#c9c9d6]">real first and last name</span>. No
              anonymous accounts — this is a class activity.
            </p>

            {isLocal && (
              <div className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-200/90">
                <span className="font-semibold">Offline demo.</span> The crowd replies are pre-written, so
                your DeepSeek key isn't being used here. Run the class server for real AI.
              </div>
            )}

            {aiBroken && !isLocal && (
              <div className="mt-3 rounded-lg border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2 text-[11px] leading-relaxed text-rose-200">
                <span className="font-semibold">AI error.</span> {ai?.detail}
              </div>
            )}

            <form onSubmit={submit} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#6f6f81]">
                    First name
                  </span>
                  <input
                    value={first}
                    onChange={(e) => setFirst(e.target.value)}
                    placeholder="Jordan"
                    autoComplete="given-name"
                    className="field"
                    maxLength={20}
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#6f6f81]">
                    Last name
                  </span>
                  <input
                    value={last}
                    onChange={(e) => setLast(e.target.value)}
                    placeholder="Reyes"
                    autoComplete="family-name"
                    className="field"
                    maxLength={24}
                  />
                </label>
              </div>

              {first && last && (
                <p className="text-[11.5px] text-[#6f6f81]">
                  You'll join as{' '}
                  <span className="font-semibold text-orbit-soft">
                    @{`${first}_${last}`.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}
                  </span>
                </p>
              )}

              {error && (
                <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
                  {error}
                </p>
              )}

              <button type="submit" disabled={!valid || busy} className="btn-primary w-full !py-3">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Enter Orbit <ArrowRight className="h-4 w-4" /></>}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3.5 text-[11.5px]">
              <button
                type="button"
                onClick={() => navigate('/teacher')}
                className="inline-flex items-center gap-1.5 font-semibold text-[#8a8a9c] hover:text-white"
              >
                <Shield className="h-3.5 w-3.5" /> Teacher sign in
              </button>
              <button
                type="button"
                onClick={() => setServerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[#5f5f70] hover:text-[#a9a9ba]"
              >
                <PlugZap className="h-3.5 w-3.5" /> Server
              </button>
            </div>

            {serverOpen && (
              <div className="mt-3 rounded-xl border border-white/[0.07] bg-ink-900 p-3">
                <p className="text-[11px] leading-relaxed text-[#7c7c90]">
                  {isLocal
                    ? 'Running the offline demo. Connect the class server to get real AI reactions shared across every phone.'
                    : 'Connected to a class server.'}{' '}
                  Ask your teacher for the address.
                </p>
                <form onSubmit={connectServer} className="mt-2 flex gap-2">
                  <input
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="https://orbit-api.onrender.com"
                    className="field !py-2 !text-[12px]"
                    spellCheck={false}
                  />
                  <button type="submit" disabled={serverBusy} className="btn-ghost !px-3 !py-2 !text-[12px]">
                    {serverBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Connect'}
                  </button>
                </form>
                <div className="mt-2 flex items-center justify-between gap-2">
                  {serverMsg && (
                    <span className={cn('text-[11px]', serverMsg === 'Connected.' ? 'text-emerald-400' : 'text-rose-300')}>
                      {serverMsg}
                    </span>
                  )}
                  {!isLocal && (
                    <button
                      type="button"
                      onClick={async () => {
                        await goOffline();
                        setServerMsg('Switched to offline demo.');
                      }}
                      className="ml-auto text-[11px] text-[#6f6f81] underline-offset-2 hover:text-white hover:underline"
                    >
                      Use offline demo
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <p className="mt-4 px-1 text-center text-[10.5px] leading-relaxed text-[#4f4f5f]">
            Orbit is a simulated app made for a Grade 9 lesson on cyberbullying. Nothing here is real social
            media, and everyone in the room can be seen by the teacher.
          </p>

          <p className="mt-2 text-center text-[10.5px] text-[#3d3d4a]">
            <Link to="/teacher" className="hover:text-[#6f6f81]">
              staff console
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
