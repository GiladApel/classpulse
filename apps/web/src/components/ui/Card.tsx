import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-zinc-200 bg-white p-5 ${className}`}>{children}</div>;
}

/** A card with a heading row: title on the start side, actions on the end side. */
export function Section({ title, actions, children, className = '' }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-zinc-200 bg-white ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-5 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

/** The top of a page: an optional link back up (eyebrow), the title, a status and the page's actions. */
export function PageHeader({ eyebrow, title, status, meta, actions }: { eyebrow?: ReactNode; title: ReactNode; status?: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-sm text-zinc-600">{eyebrow}</div>}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {status}
        </div>
        {meta && <div className="mt-1 text-sm text-zinc-600">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** One big live number with its label, e.g. "87 נוכחים". */
export function Stat({ value, label, hint, tone = 'neutral' }: { value: ReactNode; label: string; hint?: ReactNode; tone?: 'neutral' | 'warn' }) {
  return (
    <div className={`flex flex-col rounded-2xl border px-4 py-3 ${tone === 'warn' ? 'border-warn-line bg-warn-soft' : 'border-zinc-200 bg-white'}`}>
      <span className={`text-3xl font-bold tabular-nums ${tone === 'warn' ? 'text-warn' : ''}`}>{value}</span>
      <span className="text-sm text-zinc-600">{label}</span>
      {hint && <span className="text-xs text-zinc-500">{hint}</span>}
    </div>
  );
}
