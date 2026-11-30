import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Heart, LogOut, MessageCircle, Shield, UserPlus } from 'lucide-react';
import { useStore } from '../store';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import { moraleLabel, paletteFor, timeAgo } from '../lib/utils';
import type { ProfileData } from '../lib/types';

export function Profile({ self }: { self?: boolean }) {
  const { username } = useParams();
  const navigate = useNavigate();
  const { snap, loadProfile, logout } = useStore();
  const me = snap!.me!;
  const handle = self ? me.username : username || me.username;

  const [data, setData] = useState<ProfileData | null>(null);
  const [tab, setTab] = useState<'posts' | 'replies'>('posts');
  const [following, setFollowing] = useState(false);
  const isMe = handle === me.username;
  const statsKey = `${snap!.stats.posts}:${snap!.stats.comments}`;

  useEffect(() => {
    let alive = true;
    loadProfile(handle)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch(() => {
        if (alive) setData(null);
      });
    return () => {
      alive = false;
    };
  }, [handle, statsKey, loadProfile]);

  const person = data?.person ?? snap!.people[handle];
  const [from, to] = paletteFor(handle);

  const { commentCount, counts } = useMemo(() => {
    const count: Record<string, number> = {};
    for (const c of snap!.comments) count[c.postId] = (count[c.postId] || 0) + 1;
    return { commentCount: count, counts: snap!.comments.filter((c) => c.author === handle).length };
  }, [snap, handle]);

  if (!person) {
    return (
      <div className="px-4 py-16 text-center">
        <p className="font-display text-[16px] font-semibold">No such account.</p>
        <Link to="/" className="mt-3 inline-block text-[13px] font-semibold text-orbit-soft">
          Back to the feed
        </Link>
      </div>
    );
  }

  const name = `${person.first} ${person.last}`.trim() || handle.replace('@', '');
  const posts = data?.posts ?? snap!.posts.filter((p) => p.author === handle);
  const replies = data?.comments ?? snap!.comments.filter((c) => c.author === handle);
  const likesReceived = posts.reduce((sum, p) => sum + p.likes, 0);
  const canDM = data?.canDM ?? (snap!.dmTargets.includes(handle) && !isMe);

  return (
    <div>
      <div className="sticky top-[49px] z-20 flex items-center gap-2 border-b border-white/[0.06] bg-ink-950/85 px-4 py-2.5 backdrop-blur-xl md:top-0">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="-ml-1 rounded-full p-1.5 text-[#a9a9ba] transition hover:bg-white/[0.06] hover:text-white"
          aria-label="Back"
        >
          <ArrowLeft className="h-[18px] w-[18px]" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate font-display text-[15px] font-semibold leading-tight">{name}</h1>
          <p className="text-[11px] text-[#6f6f81]">
            {posts.length} {posts.length === 1 ? 'post' : 'posts'}
          </p>
        </div>
      </div>

      <div className="h-24 w-full sm:h-28" style={{ backgroundImage: `linear-gradient(120deg, ${from}, ${to})` }}>
        <div className="h-full w-full bg-gradient-to-t from-ink-950/80 to-transparent" />
      </div>

      <div className="px-4">
        <div className="-mt-11 flex items-end justify-between">
          <Avatar handle={handle} person={person} size={84} className="ring-4 ring-ink-950" />
          <div className="mb-1 flex items-center gap-2">
            {isMe ? (
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
                className="btn-ghost !px-3.5 !py-2 !text-[12px]"
              >
                <LogOut className="h-3.5 w-3.5" /> Leave
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setFollowing((v) => !v)}
                  className={following ? 'btn-ghost !px-3.5 !py-2 !text-[12px]' : 'btn-primary !px-3.5 !py-2 !text-[12px]'}
                >
                  {following ? <Check className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                  {following ? 'Following' : 'Follow'}
                </button>
                {canDM && (
                  <Link to={`/dm/${encodeURIComponent(handle)}`} className="btn-ghost !px-3 !py-2">
                    <MessageCircle className="h-4 w-4" />
                  </Link>
                )}
              </>
            )}
          </div>
        </div>

        <div className="mt-3">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[19px] font-bold leading-tight">{name}</h2>
            {person.kind === 'cast' && (
              <span className="chip !border-orbit/30 !bg-orbit/10 !text-orbit-soft">creator</span>
            )}
            {isMe && <span className="chip">you</span>}
          </div>
          <p className="text-[13px] text-[#6f6f81]">{handle}</p>

          {person.username === '@john_webber' &&
            (() => {
              const mood = moraleLabel(snap!.morale);
              return (
                <div
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                  style={{ borderColor: `${mood.color}55`, color: mood.color, background: `${mood.color}12` }}
                  title="How John is actually doing. DMs to him move this."
                >
                  <Heart className="h-3 w-3" /> he's {mood.text}
                </div>
              );
            })()}

          {person.bio && <p className="mt-2 max-w-[46ch] text-[13.5px] leading-snug text-[#c9c9d6]">{person.bio}</p>}

          <div className="mt-3 flex items-center gap-4 text-[12.5px] text-[#8a8a9c]">
            <span>
              <b className="text-white">{posts.length}</b> {posts.length === 1 ? 'post' : 'posts'}
            </span>
            <span>
              <b className="text-white">{replies.length}</b> replies
            </span>
            <span>
              <b className="text-white">{likesReceived}</b> likes
            </span>
            {person.joinedAt && (
              <span className="ml-auto hidden text-[11px] text-[#4f4f5f] sm:block">
                joined {timeAgo(person.joinedAt)} ago
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 border-b border-white/[0.06]">
        <div className="flex">
          {([
            { id: 'posts', label: 'Posts' },
            { id: 'replies', label: 'Replies' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative px-5 py-2.5 text-[13px] font-semibold transition ${
                tab === t.id ? 'text-white' : 'text-[#6f6f81] hover:text-[#c9c9d6]'
              }`}
            >
              {t.label}
              {tab === t.id && <span className="absolute inset-x-4 -bottom-px h-[2px] rounded-full bg-orbit" />}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3 px-3 py-3">
        {tab === 'posts' &&
          posts
            .slice()
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((post) => (
              <PostCard
                key={post.id}
                post={post}
                person={snap!.people[post.author]}
                me={me.username}
                commentCount={commentCount[post.id] || 0}
                preview={[]}
                onLike={() => {}}
              />
            ))}

        {tab === 'posts' && posts.length === 0 && (
          <div className="card px-5 py-10 text-center text-[13px] text-[#7c7c90]">
            No posts yet.
          </div>
        )}

        {tab === 'replies' &&
          replies
            .slice()
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((c) => {
              const post = snap!.posts.find((p) => p.id === c.postId);
              return (
                <Link key={c.id} to={post ? `/p/${post.id}` : '/'} className="card card-hover block p-3.5">
                  <p className="text-[13.5px] leading-snug text-[#dcdce6]">{c.text}</p>
                  <p className="mt-2 line-clamp-1 text-[11.5px] text-[#6f6f81]">
                    on {post ? post.text : 'a deleted post'}
                  </p>
                  <p className="mt-1 text-[10.5px] text-[#4f4f5f]">{timeAgo(c.createdAt)} ago</p>
                </Link>
              );
            })}

        {tab === 'replies' && replies.length === 0 && (
          <div className="card px-5 py-10 text-center text-[13px] text-[#7c7c90]">
            No replies yet.
          </div>
        )}
      </div>

      <p className="flex items-center justify-center gap-1.5 px-4 pb-6 text-[10.5px] text-[#3d3d4a]">
        <Shield className="h-3 w-3" /> visible to your teacher
      </p>
    </div>
  );
}
