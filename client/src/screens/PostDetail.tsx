import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Send, ShieldAlert, X } from 'lucide-react';
import { useStore } from '../store';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import { isBlocked } from '../lib/blocked';
import { cn, timeAgo } from '../lib/utils';
import type { Comment } from '../lib/types';

function CommentNode({
  comment,
  depth,
  childrenOf,
  people,
  onReply,
}: {
  comment: Comment;
  depth: number;
  childrenOf: (id: string) => Comment[];
  people: Record<string, { first: string; last: string }>;
  onReply: (id: string) => void;
}) {
  const person = people[comment.author];
  const name = person ? `${person.first} ${person.last}`.trim() : comment.author.replace('@', '');
  const replies = childrenOf(comment.id);

  return (
    <div className={cn('flex gap-2.5', depth > 0 && 'pl-1')}>
      <Link to={`/u/${encodeURIComponent(comment.author)}`} className="shrink-0">
        <Avatar handle={comment.author} person={person as any} size={depth === 0 ? 32 : 26} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-[13px] font-semibold">{name}</span>
          <span className="text-[11px] text-[#6f6f81]">{comment.author}</span>
          <span className="text-[11px] text-[#4f4f5f]">· {timeAgo(comment.createdAt)}</span>
        </div>
        <p className="mt-0.5 whitespace-pre-wrap text-[13.5px] leading-snug text-[#dcdce6]">{comment.text}</p>
        <button
          type="button"
          onClick={() => onReply(comment.id)}
          className="mt-1 text-[11.5px] font-medium text-[#6f6f81] transition hover:text-[#c9c9d6]"
        >
          Reply
        </button>

        {replies.length > 0 && (
          <div className="mt-2.5 space-y-3 border-l border-white/[0.07] pl-3">
            {replies.map((child) => (
              <CommentNode
                key={child.id}
                comment={child}
                depth={depth + 1}
                childrenOf={childrenOf}
                people={people as any}
                onReply={onReply}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PostDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { snap, like, comment } = useStore();
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);

  const post = snap!.posts.find((p) => p.id === id);
  const me = snap!.me!;
  const endRef = useRef<HTMLDivElement>(null);

  const { roots, childrenOf, total } = useMemo(() => {
    const mine = snap!.comments.filter((c) => c.postId === id);
    const byParent = new Map<string, Comment[]>();
    for (const c of mine) {
      if (!c.parentId) continue;
      const list = byParent.get(c.parentId) || [];
      list.push(c);
      byParent.set(c.parentId, list);
    }
    byParent.forEach((list) => list.sort((a, b) => a.createdAt - b.createdAt));
    return {
      roots: mine.filter((c) => !c.parentId).sort((a, b) => a.createdAt - b.createdAt),
      childrenOf: (pid: string) => byParent.get(pid) || [],
      total: mine.length,
    };
  }, [snap, id]);

  if (!post) {
    return (
      <div className="px-4 py-16 text-center">
        <p className="font-display text-[16px] font-semibold">This post is gone.</p>
        <Link to="/" className="mt-3 inline-block text-[13px] font-semibold text-orbit-soft">
          Back to the feed
        </Link>
      </div>
    );
  }

  const replyTarget = replyTo ? snap!.comments.find((c) => c.id === replyTo) : null;

  // Keep the newest reaction in view as the crowd replies live.
  const lastTotal = useRef(0);
  useEffect(() => {
    if (total > lastTotal.current && lastTotal.current > 0) {
      window.setTimeout(
        () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }),
        120,
      );
    }
    lastTotal.current = total;
  }, [total]);

  async function send() {
    if (!post || text.trim().length < 2 || busy) return;
    setBusy(true);
    try {
      await comment(post.id, text.trim(), replyTo);
      setText('');
      setReplyTo(null);
      setBlocked(null);
      window.setTimeout(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }), 250);
    } catch (err) {
      if (isBlocked(err)) setBlocked(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="sticky top-[49px] z-20 flex items-center gap-3 border-b border-white/[0.06] bg-ink-950/85 px-4 py-2.5 backdrop-blur-xl md:top-0">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="-ml-1 rounded-full p-1.5 text-[#a9a9ba] transition hover:bg-white/[0.06] hover:text-white"
          aria-label="Back"
        >
          <ArrowLeft className="h-[18px] w-[18px]" />
        </button>
        <div>
          <h1 className="font-display text-[15px] font-semibold leading-tight">Post</h1>
          <p className="text-[11px] text-[#6f6f81]">{total} comments</p>
        </div>
      </div>

      <div className="px-3 pt-3">
        <PostCard
          post={post}
          person={snap!.people[post.author]}
          me={me.username}
          commentCount={total}
          preview={[]}
          onLike={like}
        />
      </div>

      <div className="px-4 pt-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6f6f81]">
          {total === 0 ? 'No comments yet' : 'Comments'}
        </h2>
        <div className="mt-3 space-y-4 pb-32">
          {roots.map((c) => (
            <CommentNode
              key={c.id}
              comment={c}
              depth={0}
              childrenOf={childrenOf}
              people={snap!.people}
              onReply={setReplyTo}
            />
          ))}
          {total === 0 && (
            <p className="text-[13px] leading-relaxed text-[#5f5f70]">
              Be the first one in here. The room is watching.
            </p>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] z-30 border-t border-white/[0.07] bg-ink-950/92 px-3 pb-3 pt-2.5 backdrop-blur-xl md:bottom-0">
        {replyTarget && (
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-[#a9a9ba]">
            <span>
              Replying to{' '}
              <span className="font-semibold text-[#e6e6ef]">
                {snap!.people[replyTarget.author]
                  ? `${snap!.people[replyTarget.author].first} ${snap!.people[replyTarget.author].last}`.trim()
                  : replyTarget.author}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="ml-auto rounded p-0.5 hover:bg-white/10"
              aria-label="Cancel reply"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {blocked && (
          <div className="mb-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11.5px] leading-snug text-rose-200">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{blocked}</span>
          </div>
        )}
        <div className="flex items-end gap-2">
          <Avatar handle={me.username} person={me} size={32} />
          <div className="flex flex-1 items-center gap-1 rounded-2xl border border-white/[0.08] bg-ink-800 px-3 py-1.5 focus-within:border-orbit/60">
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (blocked) setBlocked(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void send();
              }}
              placeholder="add a comment"
              className="w-full bg-transparent py-1.5 text-[14px] text-white placeholder:text-[#5a5a6b] focus:outline-none"
              maxLength={300}
            />
            <button
              type="button"
              onClick={send}
              disabled={text.trim().length < 2 || busy}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-orbit text-white transition disabled:opacity-30"
              aria-label="Send comment"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
