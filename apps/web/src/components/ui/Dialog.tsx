import { X } from '../../lib/icons';
import { createContext, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Button, IconButton } from './Button';
import { Field, inputClass } from './Form';

/** A modal on the native <dialog>: the browser keeps focus inside it, Esc closes it, and the page behind is inert. */
export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="dialog-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-zinc-950 shadow-xl"
    >
      {open && (
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 id="dialog-title" className="text-lg font-semibold">
              {title}
            </h2>
            <IconButton icon={X} label="סגירה" onClick={onClose} className="-m-2" />
          </div>
          {children}
          {footer && <div className="flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}
interface PromptOptions {
  title: string;
  label: string;
  defaultValue?: string;
  confirmLabel?: string;
}
type Pending =
  | ({ kind: 'confirm'; resolve: (ok: boolean) => void } & ConfirmOptions)
  | ({ kind: 'prompt'; resolve: (value: string | null) => void } & PromptOptions);

const Ctx = createContext<{ confirm: (o: ConfirmOptions) => Promise<boolean>; prompt: (o: PromptOptions) => Promise<string | null> } | null>(null);

/** Replaces window.confirm / window.prompt with the app's own dialog. One dialog at a time. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ kind: 'confirm', resolve, ...o })), []);
  const prompt = useCallback((o: PromptOptions) => new Promise<string | null>((resolve) => setPending({ kind: 'prompt', resolve, ...o })), []);

  const cancel = () => {
    if (pending?.kind === 'confirm') pending.resolve(false);
    if (pending?.kind === 'prompt') pending.resolve(null);
    setPending(null);
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending?.kind === 'confirm') pending.resolve(true);
    if (pending?.kind === 'prompt') pending.resolve(String(new FormData(e.currentTarget).get('value') ?? '').trim());
    setPending(null);
  };

  return (
    <Ctx.Provider value={{ confirm, prompt }}>
      {children}
      <Dialog open={!!pending} onClose={cancel} title={pending?.title ?? ''}>
        {pending && (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {pending.kind === 'confirm' && pending.body && <div className="text-zinc-700">{pending.body}</div>}
            {pending.kind === 'prompt' && (
              <Field label={pending.label}>
                <input name="value" defaultValue={pending.defaultValue} maxLength={200} autoFocus className={inputClass} />
              </Field>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={cancel}>
                ביטול
              </Button>
              <Button type="submit" variant={pending.kind === 'confirm' && pending.danger ? 'danger' : 'primary'} autoFocus={pending.kind === 'confirm'}>
                {pending.confirmLabel ?? 'אישור'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </Ctx.Provider>
  );
}

function useDialogs() {
  const c = useContext(Ctx);
  if (!c) throw new Error('DialogProvider is missing');
  return c;
}
export const useConfirm = () => useDialogs().confirm;
export const usePrompt = () => useDialogs().prompt;
