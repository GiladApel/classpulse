import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Loader2 } from '../lib/icons';
import { Card, Screen } from './ui';

const LOOK = {
  busy: { Icon: Loader2, circle: 'bg-zinc-100 text-zinc-700', spin: 'animate-spin' },
  ok: { Icon: CircleCheck, circle: 'bg-ok-soft text-ok', spin: '' },
  error: { Icon: CircleAlert, circle: 'bg-bad-soft text-bad', spin: '' },
} as const;

/** A one-message screen for pages opened from a QR scan: working on it, done, or what went wrong. */
export default function ResultScreen({ state, title, children }: { state: keyof typeof LOOK; title?: string; children?: ReactNode }) {
  const { Icon, circle, spin } = LOOK[state];
  return (
    <Screen>
      <Card className="flex flex-col items-center gap-3 py-10 text-center" >
        <span className={`flex size-20 items-center justify-center rounded-full ${circle}`}>
          <Icon aria-hidden className={`size-10 ${spin}`} />
        </span>
        {title && <h1 className="text-2xl font-bold">{title}</h1>}
        {children && (
          <div role={state === 'error' ? 'alert' : 'status'} className="text-lg text-zinc-700">
            {children}
          </div>
        )}
      </Card>
    </Screen>
  );
}
