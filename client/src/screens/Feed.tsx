import { useEffect, useMemo, useRef, useState } from 'react';
import { Flame, RefreshCw, Sparkles } from 'lucide-react';
import { useStore } from '../store';
import { EnergyCard } from '../components/EnergyMeter';
import { Composer } from '../components/Composer';
import { PostCard } from '../components/PostCard';
import { cn } from '../lib/utils';

type Tab = 'foryou' | 'trending' | 'yours';

const TABS: { id: Tab; label: string }[] = [
  { id: 'foryou', label: 'For you' },
  { id: 'trending', label: 'Trending' },
  { id: 'yours', label: 'Yours' },
];

export function Feed() {
  const { snap, like, createPost, refreshFeed } = useStore();
  const [tab, setTab] = useState<Tab>('foryou');
  const [refreshing, setRefreshing] = useState(false);
  const asked = useRef(false);

  const me = snap!.me!;
  const people = snap!.people;

  // Ask the AI for a couple of fresh filler posts once per browser session.
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    if (snap?.server.mode !== 'server' || !snap?.server.ai) return;
    try {
      if (sessionStorage.getItem('orbit.feed.seeded')) return;
      sessionStorage.setItem('orbit.feed.seeded', '1');
    } catch {
      /* ignore */
    }
    const timer = window.setTimeout(() => {
      void refreshFeed();
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [snap?.server.mode, snap?.server.ai, refreshFeed]);

  const { commentCount, previews } = useMemo(() => {
    const counts: Record<string, number> = {};
    const byPost: Record<string, { author: string; text: string; name?: string }[]> = {};
    const sorted = [...snap!.comments].sort((a, b) => a.createdAt - b.createdAt);
    for (const c of sorted) {
      counts[c.postId] = (counts[c.postId] || 0) + 1;
      if (!c.parentId) {
        const person = snap!.people[c.author];
        (byPost[c.postId] ||= []).push({
          author: c.author,
          text: c.text,
          name: person ? `${person.first} ${person.last}`.trim() : c.author.replace('@', ''),
        });
      }
    }
    return { commentCount: counts, previews: byPost };
  }, [snap]);

  const posts = useMemo(() => {
    const all = [...snap!.posts].sort((a, b) => b.createdAt - a.createdAt);
    if (tab === 'trending') {
      return all
        .filter((p) => people[p.author]?.kind === 'cast')
        .sort((a, b) => b.likes - a.likes);
    }
    if (tab === 'yours') return all.filter((p) => p.author === me.username);
    return all;
  }, [snap, tab, people, me.username]);

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    await refreshFeed();
    window.setTimeout(() => setRefreshing(false), 1200);
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Tonight';
  const target = snap!.targets[me.username];

  return (
    <div className="pb-6">
      <div className="px-4 pb-1 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[#6f6f81]">
              your orbit
            </p>
            <h1 className="mt-0.5 font-display text-[23px] font-bold leading-tight">
              {greeting}, {me.first}.
            </h1>
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            aria-label="Fetch new posts"
            className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.08] bg-white/[0.02] px-3 py-1.5 text-[11.5px] font-semibold text-[#a9a9ba] transition hover:bg-white/[0.06] hover:text-white"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            <span className="hidden min-[370px]:inline">{refreshing ? 'fetching' : 'new posts'}</span>
          </button>
        </div>

        <p className="mt-1 text-[11.5px] text-[#5f5f70]">
          {snap!.stats.students} in the room · {snap!.stats.comments} comments · {snap!.stats.posts} posts
        </p>
      </div>

      {target && (
        <div className="mx-3 mt-3 animate-fade-up overflow-hidden rounded-2xl border border-rose-500/30 bg-gradient-to-br from-rose-500/[0.13] to-orange-500/[0.05] p-4">
          <div className="flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.16em] text-rose-300">
            <Flame className="h-3.5 w-3.5" /> noah turned on you
          </div>
          <p className="mt-1.5 text-[13.5px] font-medium leading-snug text-rose-50">
            He saw you backing John. Now the room is laughing at you too.
          </p>
          <div className="mt-3 flex items-center gap-2.5">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/40">
              <div
                className="h-full rounded-full bg-rose-400 transition-[width] duration-700"
                style={{ width: `${Math.max(4, Math.min(100, (target.heat / 3) * 100))}%` }}
              />
            </div>
            <span className="text-[10.5px] font-semibold text-rose-200">
              {target.defenders
                ? `${target.defenders} had your back`
                : 'nobody yet'}
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-rose-200/70">
            The pressure drops when classmates defend you — in the comments or in a DM. Staying quiet keeps
            it on you.
          </p>
        </div>
      )}

      <div className="px-3 pt-3 xl:hidden">
        <EnergyCard energy={snap!.energy} reason={snap!.lastReason} dense />
      </div>

      <div className="px-3 pt-3">
        <Composer onSubmit={createPost} compact placeholder="what's the room talking about?" me={me} />
      </div>

      <div className="sticky top-[49px] z-20 mt-3 border-y border-white/[0.06] bg-ink-950/85 backdrop-blur-xl md:top-0">
        <div className="no-scrollbar flex overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'relative shrink-0 px-5 py-2.5 text-[13px] font-semibold transition',
                tab === t.id ? 'text-white' : 'text-[#6f6f81] hover:text-[#c9c9d6]',
              )}
            >
              {t.label}
              {tab === t.id && (
                <span className="absolute inset-x-4 -bottom-px h-[2px] rounded-full bg-orbit" />
              )}
            </button>
          ))}
          <span className="ml-auto flex items-center gap-1.5 pr-4 text-[10.5px] font-medium text-[#4f4f5f]">
            <Sparkles className="h-3 w-3" />
            {snap!.server.mode === 'local'
              ? 'demo'
              : snap!.server.ok === false
                ? 'scripted'
                : snap!.server.ai
                  ? 'live'
                  : 'scripted'}
          </span>
        </div>
      </div>

      <div className="space-y-3 px-3 pt-3">
        {posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            person={people[post.author]}
            me={me.username}
            commentCount={commentCount[post.id] || 0}
            preview={(previews[post.id] || []).slice(0, 2)}
            onLike={like}
          />
        ))}

        {posts.length === 0 && (
          <div className="card px-5 py-10 text-center">
            <p className="font-display text-[15px] font-semibold">
              {tab === 'yours' ? "You haven't posted yet." : 'Nothing here yet.'}
            </p>
            <p className="mx-auto mt-1 max-w-[34ch] text-[12.5px] leading-relaxed text-[#7c7c90]">
              {tab === 'yours'
                ? 'Say something the room will actually react to.'
                : 'Pull in new posts or start the conversation yourself.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
