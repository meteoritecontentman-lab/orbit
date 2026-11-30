import { Heart, MessageCircle, Radio } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Person, Post } from '../lib/types';
import { cn, fakeDuration, formatCount, timeAgo } from '../lib/utils';
import { Avatar } from './Avatar';

const TYPE_LABEL: Record<Post['type'], string> = {
  video: 'Video',
  photo: 'Photo',
  stream: 'Stream',
};

export function PostCard({
  post,
  person,
  commentCount,
  preview,
  me,
  onLike,
  highlight,
}: {
  post: Post;
  person?: Person | null;
  commentCount: number;
  preview: { author: string; text: string; name?: string }[];
  me?: string | null;
  onLike: (id: string) => void;
  highlight?: boolean;
}) {
  const liked = Boolean(me && post.likedBy.includes(me));
  const name = person ? `${person.first} ${person.last}`.trim() : post.author.replace('@', '');
  const isLive = post.type === 'stream';

  return (
    <article
      className={cn(
        'card animate-fade-up p-3.5 transition-colors sm:p-4',
        highlight && 'border-orbit/30 shadow-[0_0_0_1px_rgba(139,92,246,.15)]',
      )}
    >
      <header className="flex items-start gap-3">
        <Link to={`/u/${encodeURIComponent(post.author)}`} className="shrink-0">
          <Avatar handle={post.author} person={person} size={42} />
        </Link>
        <div className="min-w-0 flex-1 pt-1">
          <div className="flex items-center gap-1.5">
            <Link
              to={`/u/${encodeURIComponent(post.author)}`}
              className="truncate text-[14px] font-semibold leading-tight hover:underline"
            >
              {name}
            </Link>
            <span className="truncate text-[12.5px] text-[#6f6f81]">{post.author}</span>
            <span className="text-[#43434f]">·</span>
            <span className="shrink-0 text-[12px] text-[#6f6f81]">{timeAgo(post.createdAt)}</span>
            {isLive && <Radio className="ml-0.5 h-3 w-3 shrink-0 text-rose-400" />}
          </div>
        </div>
      </header>

      <Link to={`/p/${post.id}`} className="mt-3 block">
        <p className="whitespace-pre-wrap text-[15px] leading-[1.45] text-[#e6e6ef]">{post.text}</p>
      </Link>

      <Link to={`/p/${post.id}`} className="mt-3 block">
        <div
          className="relative max-h-[300px] overflow-hidden rounded-2xl border border-white/[0.06]"
          style={{ backgroundImage: `linear-gradient(150deg, ${post.art?.from ?? '#1a1a2e'}, ${post.art?.to ?? '#08080f'})` }}
        >
          <div className="grain absolute inset-0 opacity-70" />
          <div className="relative grid aspect-[16/10] max-h-[300px] place-items-center">
            <span className="text-[62px] leading-none drop-shadow-[0_10px_30px_rgba(0,0,0,.55)] sm:text-[72px]">
              {post.art?.emoji ?? '📸'}
            </span>
          </div>

          <span
            className={cn(
              'absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-bold uppercase tracking-wider backdrop-blur',
              isLive ? 'bg-rose-600/90 text-white' : 'bg-black/45 text-white/85',
            )}
          >
            {isLive && <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-white" />}
            {isLive ? 'Live' : TYPE_LABEL[post.type]}
          </span>

          <span className="pointer-events-none absolute bottom-2.5 left-2.5 max-w-[60%] truncate text-[10.5px] font-medium text-white/40">
            {post.author}
          </span>

          {post.type !== 'photo' && (
            <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-white/85">
              {isLive ? '2 watching' : fakeDuration(post.id)}
            </span>
          )}
        </div>
      </Link>

      <div className="mt-3 flex items-center gap-1">
        <button
          type="button"
          onClick={() => onLike(post.id)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] font-semibold transition active:scale-95',
            liked ? 'text-rose-400' : 'text-[#8a8a9c] hover:bg-white/[0.04] hover:text-[#c9c9d6]',
          )}
          aria-pressed={liked}
          aria-label={liked ? 'Unlike' : 'Like'}
        >
          <Heart className={cn('h-[18px] w-[18px] transition', liked && 'fill-rose-500 stroke-rose-500')} />
          <span className="tabular-nums">{formatCount(post.likes)}</span>
        </button>

        <Link
          to={`/p/${post.id}`}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12.5px] font-semibold text-[#8a8a9c] transition hover:bg-white/[0.04] hover:text-[#c9c9d6]"
        >
          <MessageCircle className="h-[18px] w-[18px]" />
          <span className="tabular-nums">{commentCount}</span>
        </Link>
      </div>

      {preview.length > 0 && (
        <div className="mt-1 space-y-1.5 border-t border-white/[0.05] pt-2.5">
          {preview.map((c, i) => (
            <p key={i} className="line-clamp-1 text-[12.5px] leading-snug text-[#a9a9ba]">
              <span className="font-semibold text-[#d6d6e2]">{c.name ?? c.author.replace('@', '')}</span>{' '}
              {c.text}
            </p>
          ))}
          {commentCount > preview.length && (
            <Link
              to={`/p/${post.id}`}
              className="inline-block text-[12px] font-medium text-[#6f6f81] hover:text-[#a9a9ba]"
            >
              view all {commentCount} comments
            </Link>
          )}
        </div>
      )}
    </article>
  );
}
