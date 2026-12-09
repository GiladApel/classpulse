import { CircleAlert, CircleCheck } from '../../lib/icons';
import { createContext, type ReactNode, useCallback, useContext, useState } from 'react';

interface Toast {
  id: number;
  kind: 'ok' | 'error';
  text: string;
}

const Ctx = createContext<{ ok: (text: string) => void; error: (text: string) => void } | null>(null);
let next = 0;

/** Short messages after an action ("the sheet was updated"); screen readers hear them through the live region. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++next;
    setToasts((t) => [...t.slice(-2), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);
  const ok = useCallback((text: string) => show('ok', text), [show]);
  const error = useCallback((text: string) => show('error', text), [show]);

  return (
    <Ctx.Provider value={{ ok, error }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-md items-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm text-white shadow-lg">
            {t.kind === 'ok' ? <CircleCheck aria-hidden className="size-4 shrink-0" /> : <CircleAlert aria-hidden className="size-4 shrink-0 text-red-300" />}
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error('ToastProvider is missing');
  return c;
}
