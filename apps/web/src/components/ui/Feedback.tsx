import { CircleAlert, Loader2, type LucideIcon } from '../../lib/icons';
import type { ReactNode } from 'react';

/** An inline error; `onRetry` adds a "try again" link. Renders nothing without a message. */
export function ErrorText({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl border border-bad-line bg-bad-soft px-3 py-2 text-sm text-bad">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="flex-1">{children}</span>
      {onRetry && (
        <button onClick={onRetry} className="font-medium underline underline-offset-2">
          ניסיון נוסף
        </button>
      )}
    </p>
  );
}

/** What an empty list looks like: what is missing and what to do next. */
export function EmptyState({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      {Icon && (
        <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-600">
          <Icon aria-hidden className="size-6" />
        </span>
      )}
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-sm text-sm text-zinc-600">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Grey placeholder lines while a list loads, so an empty state never flashes first. */
export function Skeleton({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="טוען" className={`flex flex-col gap-3 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-zinc-200" style={{ width: `${90 - i * 15}%` }} />
      ))}
    </div>
  );
}

export function Spinner({ label = 'טוען', className = '' }: { label?: string; className?: string }) {
  return (
    <span role="status" className={`inline-flex items-center gap-2 text-zinc-600 ${className}`}>
      <Loader2 aria-hidden className="size-5 animate-spin" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
