import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, KeyRound, Loader2, Server, Shield, WifiOff } from 'lucide-react';
import { useStore } from '../store';
import { OrbitMark } from '../components/Shell';
import { toMessage } from '../lib/errors';
import { cn } from '../lib/utils';

/**
 * Shown when there is no backend at all: static hosting with no server and no
 * key saved. There is deliberately no "demo" option — the crowd is AI or it
 * isn't there.
 */
export function Connect() {
  const { connect, connectKey } = useStore();
  const [key, setKey] = useState('');
  const [url, setUrl] = useState(
    typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
      ? 'http://localhost:8790'
      : '',
  );
  const [busy, setBusy] = useState<'key' | 'server' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function submitKey(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy('key');
    setMsg(null);
    setOk(null);
    try {
      await connectKey(key);
    } catch (err) {
      setMsg(toMessage(err));
      setBusy(null);
    }
  }

  async function submitServer(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy('server');
    setMsg(null);
    setOk(null);
    try {
      await connect(url);
      setOk('Connected to the class server.');
    } catch (err) {
      setMsg(toMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="relative min-h-dvh overflow-hidden bg-ink-950">
      <div className="pointer-events-none absolute -left-32 -top-40 h-[420px] w-[420px] rounded-full bg-orbit/20 blur-[120px]" />
      <div className="pointer-events-none absolute -right-24 top-1/3 h-[360px] w-[360px] rounded-full bg-cyan-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute inset-0 grain opacity-30" />

      <div className="relative mx-auto w-full max-w-[560px] px-5 py-12">
        <div className="flex items-center gap-3">
          <OrbitMark size={44} />
          <div>
            <div className="font-display text-[26px] font-bold leading-none tracking-tight">orbit</div>
            <div className="mt-1 text-[11.5px] text-[#6f6f81]">connect a brain</div>
          </div>
        </div>

        <h1 className="mt-8 font-display text-[28px] font-bold leading-tight tracking-tight text-balance">
          This build has no crowd yet.
        </h1>
        <p className="mt-2 max-w-[44ch] text-[13.5px] leading-relaxed text-[#8a8a9c]">
          Orbit doesn't fake it. Pick one of these and every reply, DM and callout comes from DeepSeek.
        </p>

        {msg && (
          <p className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2.5 text-[12.5px] text-rose-200">
            {msg}
          </p>
        )}
        {ok && (
          <p className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-[12.5px] text-emerald-200">
            {ok}
          </p>
        )}

        <div className="mt-5 space-y-3">
          {/* solo */}
          <form onSubmit={submitKey} className="card p-4">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#d6d6e2]">
              <KeyRound className="h-4 w-4 text-orbit-soft" />
              Use my DeepSeek key on this device
              <span className="ml-auto rounded-md border border-emerald-400/25 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                real ai
              </span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#7c7c90]">
              The key is saved in this browser only and sent straight to api.deepseek.com. Nothing is uploaded
              to this site. Single device — other phones get their own room.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                type="password"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="sk-..."
                spellCheck={false}
                autoComplete="off"
                className="field !py-2.5 !text-[13px]"
              />
              <button
                type="submit"
                disabled={!key.trim().startsWith('sk-') || busy !== null}
                className="btn-primary shrink-0 !px-3.5 !py-2.5 !text-[12.5px]"
              >
                {busy === 'key' ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Use key <ArrowRight className="h-3.5 w-3.5" /></>}
              </button>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-[#5f5f70]">
              <Shield className="h-3 w-3" /> Needs a browser with internet access to DeepSeek.
            </p>
          </form>

          {/* class server */}
          <form onSubmit={submitServer} className="card p-4">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#d6d6e2]">
              <Server className="h-4 w-4 text-cyan-300" />
              Connect the class server
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#7c7c90]">
              One shared room for every phone: same feed, same energy meter, one teacher console.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="http://192.168.1.20:8790"
                spellCheck={false}
                className="field !py-2.5 !text-[13px]"
              />
              <button type="submit" disabled={!url.trim() || busy !== null} className="btn-ghost shrink-0 !px-3.5 !py-2.5 !text-[12.5px]">
                {busy === 'server' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Connect'}
              </button>
            </div>
          </form>
        </div>

        <div className={cn('mt-5 rounded-xl border border-white/[0.06] bg-ink-900 p-3 text-[11px] leading-relaxed text-[#6f6f81]')}>
          <p className="flex items-center gap-1.5 font-semibold text-[#a9a9ba]">
            <WifiOff className="h-3.5 w-3.5" /> Running it for a class?
          </p>
          <p className="mt-1">
            On the laptop that has <code className="text-[#a9a9ba]">server/.env</code> with the key, run{' '}
            <code className="text-[#a9a9ba]">npm run build &amp;&amp; npm start</code> and connect to{' '}
            <code className="text-[#a9a9ba]">http://&lt;that-laptop&gt;:8790</code>.
          </p>
        </div>

        <Link to="/teacher" className="mt-4 block text-center text-[11px] text-[#4f4f5f] hover:text-[#8a8a9c]">
          teacher console
        </Link>
      </div>
    </div>
  );
}
