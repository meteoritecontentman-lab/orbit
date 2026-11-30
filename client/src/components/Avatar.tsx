import { avatarStyle, cn, initials } from '../lib/utils';
import type { Person } from '../lib/types';

export function Avatar({
  handle,
  person,
  size = 40,
  className,
  ring,
}: {
  handle: string;
  person?: Person | null;
  size?: number;
  className?: string;
  ring?: boolean;
}) {
  return (
    <div
      className={cn(
        'relative grid shrink-0 select-none place-items-center overflow-hidden rounded-full font-semibold text-white/95 ring-1 ring-inset ring-white/15',
        ring && 'ring-2 ring-orbit/60 ring-offset-2 ring-offset-ink-950',
        className,
      )}
      style={{ ...avatarStyle(handle), width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden
    >
      <span className="drop-shadow-sm">{initials(person?.first, person?.last, handle)}</span>
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
    </div>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn('relative flex h-2 w-2', className)}>
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
    </span>
  );
}
