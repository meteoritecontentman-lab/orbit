import { useState } from 'react';
import { Camera, Gamepad2, Loader2, Video } from 'lucide-react';
import type { Person, PostType } from '../lib/types';
import { cn } from '../lib/utils';
import { Avatar } from './Avatar';

const TYPES: { id: PostType; label: string; icon: typeof Camera }[] = [
  { id: 'photo', label: 'Photo', icon: Camera },
  { id: 'video', label: 'Video', icon: Video },
  { id: 'stream', label: 'Stream', icon: Gamepad2 },
];

export function Composer({
  onSubmit,
  placeholder = "what's happening",
  compact,
  autoFocus,
  onDone,
  className,
  me,
}: {
  onSubmit: (text: string, type: PostType) => Promise<void>;
  placeholder?: string;
  compact?: boolean;
  autoFocus?: boolean;
  onDone?: () => void;
  className?: string;
  me?: Person | null;
}) {
  const [text, setText] = useState('');
  const [type, setType] = useState<PostType>('photo');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = text.trim().length >= 2;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(text.trim(), type);
      setText('');
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn('card p-3.5', className)}>
      <div className="flex gap-3">
        {me ? (
          <Avatar handle={me.username} person={me} size={36} />
        ) : (
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-orbit to-cyan-400 text-[13px] font-bold text-white">
            +
          </div>
        )}
        <textarea
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value.slice(0, 280))}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit();
          }}
          rows={compact ? 2 : 3}
          placeholder={placeholder}
          className="min-h-[46px] w-full resize-none bg-transparent text-[15px] leading-snug text-[#ececf3] placeholder:text-[#5a5a6b] focus:outline-none"
        />
      </div>

      <div className="mt-2 flex items-center gap-1.5 border-t border-white/[0.05] pt-2.5">
        {TYPES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setType(id)}
            aria-label={label}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold transition',
              type === id
                ? 'bg-orbit/15 text-orbit-soft ring-1 ring-inset ring-orbit/30'
                : 'text-[#7c7c90] hover:bg-white/[0.04] hover:text-[#b6b6c6]',
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="hidden min-[380px]:inline">{label}</span>
          </button>
        ))}

        <span className={cn('ml-auto text-[11px] tabular-nums', text.length > 240 ? 'text-amber-400' : 'text-[#4f4f5f]')}>
          {text.length > 200 ? `${text.length}/280` : ''}
        </span>

        <button type="button" onClick={submit} disabled={!valid || busy} className="btn-primary !px-4 !py-1.5 !text-[12.5px]">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Post'}
        </button>
      </div>

      {error && <p className="mt-2 text-[11.5px] text-rose-400">{error}</p>}
    </div>
  );
}
