import { Loader2, type LucideIcon, Upload } from '../../lib/icons';
import { type ReactNode, useId } from 'react';
import type { Variant } from './Button';

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-zinc-800">
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-zinc-600">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-950 placeholder:text-zinc-500 focus:border-accent focus:outline-none focus:ring-2 focus:ring-zinc-950/10 disabled:bg-zinc-50';

const PICKER: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover',
  secondary: 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50',
  danger: 'border border-bad-line bg-white text-bad hover:bg-bad-soft',
  ghost: 'text-zinc-700 hover:bg-zinc-100',
};

/**
 * A button that opens the file chooser (or the camera, with `capture`). The input itself stays reachable by its label.
 * `onFile` gets the one chosen file; with `multiple`, `onFiles` gets them all.
 */
export function FilePicker({
  label,
  accept,
  onFile,
  onFiles,
  multiple,
  icon: Icon = Upload,
  variant = 'secondary',
  busy,
  disabled,
  capture,
}: {
  label: string;
  accept: string;
  onFile?: (file: File) => void;
  onFiles?: (files: File[]) => void;
  multiple?: boolean;
  icon?: LucideIcon;
  variant?: Variant;
  busy?: boolean;
  disabled?: boolean;
  capture?: 'environment' | 'user';
}) {
  const id = useId();
  const off = busy || disabled;
  const Shown = busy ? Loader2 : Icon;
  return (
    <label
      htmlFor={id}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${PICKER[variant]} ${off ? 'pointer-events-none opacity-60' : ''}`}
    >
      <Shown aria-hidden className={`size-[1.15em] ${busy ? 'animate-spin' : ''}`} />
      {label}
      <input
        id={id}
        type="file"
        accept={accept}
        capture={capture}
        multiple={multiple}
        disabled={off}
        className="sr-only"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length === 0) return;
          onFiles?.(files);
          onFile?.(files[0]);
        }}
      />
    </label>
  );
}

export function Screen({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-4">{children}</main>;
}
