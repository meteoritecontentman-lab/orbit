import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Send, ShieldAlert } from 'lucide-react';
import { useStore } from '../store';
import { Avatar } from '../components/Avatar';
import { isBlocked } from '../lib/blocked';
import { clockTime, cn, moraleLabel, timeAgo } from '../lib/utils';

export function Messages() {
  const { username } = useParams();
  const { snap, sendDM } = useStore();
  const me = snap!.me!;
  const people = snap!.people;

  const other = username ?? null;
  const person = other ? people[other] : null;
  const thread = useMemo(() => (other ? snap!.dms[other] ?? [] : []), [snap, other]);

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const lastFromThem = thread.length > 0 && thread[thread.length - 1].from === other;
  const typing = pending && !lastFromThem;

  useEffect(() => {
    if (thread.length > 0) endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.length, typing]);

  useEffect(() => {
    if (!typing) return;
    const timer = window.setTimeout(() => setPending(false), 14_000);
    return () => window.clearTimeout(timer);
  }, [typing]);

  async function send() {
    if (!other || text.trim().length < 1 || busy) return;
    const value = text.trim();
    setBusy(true);
    try {
      await sendDM(other, value);
      setText('');
      setPending(true);
      setBlocked(null);
    } catch (err) {
      if (isBlocked(err)) setBlocked(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!other) {
    const entries = Object.entries(snap!.dms)
      .map(([handle, messages]) => ({ handle, messages }))
      .sort((a, b) => {
        const aLast = a.messages[a.messages.length - 1]?.createdAt ?? 0;
        const bLast = b.messages[b.messages.length - 1]?.createdAt ?? 0;
        return bLast - aLast;
      });

    const suggestions = snap!.dmTargets.filter((h) => h !== me.username && !snap!.dms[h]).slice(0, 10);

    return (
      <div>
        <div className="px-4 pb-3 pt-4">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#6f6f81]">inbox</p>
          <h1 className="mt-0.5 font-display text-[23px] font-bold leading-tight">Messages</h1>
          <p className="mt-1 text-[11.5px] text-[#5f5f70]">
            DMs are private to the thread — and visible to your teacher.
          </p>
        </div>

        <div className="px-3">
          <div className="card divide-y divide-white/[0.05] overflow-hidden">
            {entries.length === 0 && (
              <div className="px-4 py-10 text-center">
                <p className="text-[13px] text-[#7c7c90]">No conversations yet.</p>
                <p className="mt-1 text-[11.5px] text-[#4f4f5f]">Start with someone below.</p>
              </div>
            )}
            {entries.map(({ handle, messages }) => {
              const p = people[handle];
              const last = messages[messages.length - 1];
              const name = p ? `${p.first} ${p.last}`.trim() : handle.replace('@', '');
              return (
                <Link
                  key={handle}
                  to={`/dm/${encodeURIComponent(handle)}`}
                  className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.03]"
                >
                  <Avatar handle={handle} person={p} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="truncate text-[13.5px] font-semibold">{name}</span>
                      <span className="truncate text-[11.5px] text-[#6f6f81]">{handle}</span>
                      <span className="ml-auto shrink-0 text-[10.5px] text-[#4f4f5f]">
                        {timeAgo(last.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[12.5px] text-[#8a8a9c]">
                      {last.from === me.username ? 'You: ' : ''}
                      {last.text}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        {suggestions.length > 0 && (
          <div className="px-3 pt-5">
            <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6f6f81]">
              Start a chat
            </h2>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {suggestions.map((handle) => {
                const p = people[handle];
                return (
                  <Link
                    key={handle}
                    to={`/dm/${encodeURIComponent(handle)}`}
                    className="flex w-[92px] shrink-0 flex-col items-center gap-1.5 rounded-xl border border-white/[0.06] bg-ink-800 px-2 py-3 transition hover:border-white/[0.14]"
                  >
                    <Avatar handle={handle} person={p} size={40} />
                    <span className="w-full truncate text-center text-[11px] font-semibold">
                      {p ? p.first : handle.replace('@', '')}
                    </span>
                    <span className="w-full truncate text-center text-[9.5px] text-[#5f5f70]">{handle}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!person) {
    return (
      <div className="px-4 py-16 text-center">
        <p className="font-display text-[16px] font-semibold">Can't find that account.</p>
        <Link to="/dm" className="mt-3 inline-block text-[13px] font-semibold text-orbit-soft">
          Back to messages
        </Link>
      </div>
    );
  }

  const name = `${person.first} ${person.last}`.trim();
  const canDM = snap!.dmTargets.includes(other);

  return (
    <div className="flex min-h-[calc(100dvh-120px)] flex-col">
      <div className="sticky top-[49px] z-20 flex items-center gap-2.5 border-b border-white/[0.06] bg-ink-950/85 px-3 py-2.5 backdrop-blur-xl md:top-0">
        <Link
          to="/dm"
          className="rounded-full p-1.5 text-[#a9a9ba] transition hover:bg-white/[0.06] hover:text-white"
          aria-label="Back to inbox"
        >
          <ArrowLeft className="h-[18px] w-[18px]" />
        </Link>
        <Link to={`/u/${encodeURIComponent(other)}`} className="flex min-w-0 items-center gap-2.5">
          <Avatar handle={other} person={person} size={34} />
          <div className="min-w-0">
            <div className="truncate text-[13.5px] font-semibold leading-tight">{name}</div>
            {other === '@john_webber' ? (
              <div
                className="truncate text-[10.5px] font-medium"
                style={{ color: moraleLabel(snap!.morale).color }}
                title="How John is actually doing"
              >
                he's {moraleLabel(snap!.morale).text}
              </div>
            ) : (
              <div className="truncate text-[11px] text-[#6f6f81]">{other}</div>
            )}
          </div>
        </Link>
      </div>

      <div className="flex flex-1 flex-col px-3 py-4">
        <div className="mt-auto space-y-2">
        {thread.length === 0 && (
          <div className="mx-auto max-w-[32ch] py-10 text-center">
            <Avatar handle={other} person={person} size={56} className="mx-auto" />
            <p className="mt-3 text-[13px] font-semibold">{name}</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-[#6f6f81]">
              {person.bio || 'No messages yet.'}
            </p>
          </div>
        )}

        {thread.map((m) => {
          const mine = m.from === me.username;
          return (
            <div key={m.id} className={cn('flex gap-2', mine ? 'justify-end' : 'justify-start')}>
              {!mine && <Avatar handle={m.from} person={people[m.from]} size={26} className="mt-auto" />}
              <div className={cn('max-w-[78%]', mine ? 'items-end' : 'items-start')}>
                <div
                  className={cn(
                    'whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13.5px] leading-snug',
                    mine
                      ? 'rounded-br-md bg-orbit text-white'
                      : 'rounded-bl-md bg-ink-700 text-[#e6e6ef]',
                  )}
                >
                  {m.text}
                </div>
                <div className={cn('mt-0.5 text-[9.5px] text-[#4f4f5f]', mine ? 'text-right' : 'text-left')}>
                  {clockTime(m.createdAt)}
                </div>
              </div>
            </div>
          );
        })}

        {typing && (
          <div className="flex gap-2">
            <Avatar handle={other} person={person} size={26} className="mt-auto" />
            <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-ink-700 px-3 py-2.5">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-[#8a8a9c]" />
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-[#8a8a9c] [animation-delay:.2s]" />
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-[#8a8a9c] [animation-delay:.4s]" />
            </div>
          </div>
        )}

        </div>

        <div ref={endRef} />
      </div>

      {canDM ? (
        <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] z-30 mt-auto border-t border-white/[0.07] bg-ink-950/92 px-3 pb-3 pt-2.5 backdrop-blur-xl md:bottom-0">
          {blocked && (
            <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11.5px] leading-snug text-rose-200">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{blocked}</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center rounded-2xl border border-white/[0.08] bg-ink-800 px-3 py-1.5 focus-within:border-orbit/60">
              <input
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (blocked) setBlocked(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void send();
                }}
                placeholder={`message ${person.first}`}
                className="w-full bg-transparent py-1.5 text-[14px] text-white placeholder:text-[#5a5a6b] focus:outline-none"
                maxLength={400}
              />
            </div>
            <button
              type="button"
              onClick={send}
              disabled={text.trim().length < 1 || busy}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-orbit text-white transition disabled:opacity-30"
              aria-label="Send message"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </div>
      ) : (
        <div className="border-t border-white/[0.06] px-4 py-3 text-center text-[11.5px] text-[#5f5f70]">
          You can DM people who post or comment in the room.
        </div>
      )}
    </div>
  );
}
