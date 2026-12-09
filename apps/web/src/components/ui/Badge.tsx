import type { LucideIcon } from '../../lib/icons';
import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'ok' | 'warn' | 'bad' | 'dark';

const TONES: Record<Tone, string> = {
  neutral: 'bg-zinc-100 text-zinc-700',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  dark: 'bg-accent text-white',
};

/** Status is an icon and a word, never colour alone. */
export function Badge({ tone = 'neutral', icon: Icon, title, children }: { tone?: Tone; icon?: LucideIcon; title?: string; children: ReactNode }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ${TONES[tone]}`}>
      {Icon && <Icon aria-hidden className="size-3.5 shrink-0" />}
      {children}
    </span>
  );
}

/** A live dot that pulses, for "now" states. */
export function LiveDot({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden className={`relative inline-flex size-2 ${className}`}>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />
      <span className="relative inline-flex size-2 rounded-full bg-ok" />
    </span>
  );
}
