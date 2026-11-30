import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '../lib/utils';
import { LiveDot } from './Avatar';

function useAnimatedNumber(target: number) {
  const [value, setValue] = useState(target);
  const valueRef = useRef(target);

  useEffect(() => {
    const from = valueRef.current;
    if (from === target) return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 650);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (target - from) * eased);
      valueRef.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return value;
}

const GRADIENT = 'linear-gradient(90deg,#f43f5e 0%,#f59e0b 48%,#22c55e 100%)';

export function phaseFor(energy: number) {
  if (energy < 34)
    return { label: 'With Noah', sub: 'the room is laughing', color: '#fb7185', short: 'with noah' };
  if (energy < 67)
    return { label: 'Split', sub: "people aren't sure", color: '#fbbf24', short: 'split' };
  return { label: 'With John', sub: 'the room turned', color: '#34d399', short: 'with john' };
}

export function EnergyCard({
  energy,
  reason,
  className,
  dense,
}: {
  energy: number;
  reason?: string;
  className?: string;
  dense?: boolean;
}) {
  const display = useAnimatedNumber(energy);
  const phase = phaseFor(energy);
  const [delta, setDelta] = useState(0);
  const prev = useRef(energy);

  useEffect(() => {
    const change = energy - prev.current;
    prev.current = energy;
    if (change === 0) return;
    setDelta(change);
    const timer = window.setTimeout(() => setDelta(0), 2600);
    return () => window.clearTimeout(timer);
  }, [energy]);

  return (
    <div className={cn('card relative overflow-hidden', dense ? 'p-3.5' : 'p-4', className)}>
      <div
        className="pointer-events-none absolute -right-14 -top-16 h-40 w-40 rounded-full blur-3xl"
        style={{ background: phase.color, opacity: 0.16 }}
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#8a8a9c]">
              Crowd Energy
            </span>
            <LiveDot />
          </div>
          <div className="mt-1.5 flex items-end gap-2">
            <span className="font-display text-[34px] font-bold leading-none tabular-nums">{display}</span>
            <span className="pb-0.5 text-[11px] font-medium text-[#6b6b7d]">/100</span>
            {delta !== 0 && (
              <span
                className={cn(
                  'mb-1 inline-flex animate-pop items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold',
                  delta > 0 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300',
                )}
              >
                {delta > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                {delta > 0 ? `+${delta}` : delta}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="text-[12.5px] font-semibold" style={{ color: phase.color }}>
            {phase.label}
          </div>
          <div className="text-[10.5px] text-[#6b6b7d]">{phase.sub}</div>
        </div>
      </div>

      <div className="relative mt-3.5">
        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-ink-600">
          <div className="absolute inset-0 opacity-20" style={{ backgroundImage: GRADIENT }} />
          <div
            className="absolute inset-0 transition-[clip-path] duration-700 ease-out"
            style={{ backgroundImage: GRADIENT, clipPath: `inset(0 ${100 - Math.max(1.5, energy)}% 0 0)` }}
          />
        </div>
        <div
          className="absolute h-[18px] w-[3px] rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,.7)] transition-[left] duration-700 ease-out"
          style={{ left: `calc(${Math.min(99, Math.max(0, energy))}% - 1.5px)`, top: -4 }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-[#5f5f70]">
        <span>0 · with noah</span>
        <span>100 · with john</span>
      </div>

      {reason && !dense && (
        <p className="mt-2.5 border-t border-white/[0.05] pt-2.5 text-[11.5px] leading-snug text-[#7c7c90]">
          {reason}
        </p>
      )}
    </div>
  );
}

/** Compact version for the desktop rail. */
export function EnergyMini({ energy }: { energy: number }) {
  const phase = phaseFor(energy);
  return (
    <div className="card p-3">
      <div className="flex items-center justify-between">
        <span className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#6f6f81]">Crowd energy</span>
        <LiveDot />
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="font-display text-[24px] font-bold leading-none tabular-nums">{energy}</span>
        <span className="text-[9.5px] text-[#5f5f70]">/100</span>
        <span className="ml-auto text-[10px] font-semibold" style={{ color: phase.color }}>
          {phase.label}
        </span>
      </div>
      <div className="relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink-600">
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: GRADIENT }} />
        <div
          className="absolute inset-0 transition-[clip-path] duration-700 ease-out"
          style={{ backgroundImage: GRADIENT, clipPath: `inset(0 ${100 - Math.max(2, energy)}% 0 0)` }}
        />
      </div>
    </div>
  );
}

export function EnergyPill({ energy }: { energy: number }) {
  const phase = phaseFor(energy);
  const display = useAnimatedNumber(energy);
  return (
    <div className="flex items-center gap-2 rounded-full border border-white/[0.08] bg-ink-800/80 py-1 pl-2.5 pr-2.5 backdrop-blur">
      <div className="relative h-1.5 w-14 overflow-hidden rounded-full bg-ink-600">
        <div className="absolute inset-0 opacity-25" style={{ backgroundImage: GRADIENT }} />
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700"
          style={{ width: `${Math.max(3, energy)}%`, backgroundImage: GRADIENT }}
        />
      </div>
      <span className="text-[12px] font-bold tabular-nums" style={{ color: phase.color }}>
        {display}
      </span>
    </div>
  );
}

export function EnergySparkline({
  history,
  className,
}: {
  history: { t: number; v: number }[];
  className?: string;
}) {
  const points = history.slice(-40);
  if (points.length < 2) {
    return (
      <div className={cn('flex h-12 items-center gap-1.5 text-[11px] text-[#5f5f70]', className)}>
        <Minus className="h-3 w-3" /> waiting for movement
      </div>
    );
  }
  const width = 100;
  const height = 36;
  const min = Math.min(...points.map((p) => p.v), 100);
  const max = Math.max(...points.map((p) => p.v), 0);
  const span = Math.max(8, max - min);
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * width;
    const y = height - ((p.v - min) / span) * (height - 4) - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });
  const last = coords[coords.length - 1];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={cn('h-12 w-full', className)}>
      <defs>
        <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${height} ${coords.join(' ')} ${width},${height}`} fill="url(#spark)" />
      <polyline
        points={coords.join(' ')}
        fill="none"
        stroke="#a78bfa"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last.split(',')[0]} cy={last.split(',')[1]} r="2.2" fill="#c4b5fd" />
    </svg>
  );
}
