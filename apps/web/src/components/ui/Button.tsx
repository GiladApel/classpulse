import { Loader2, type LucideIcon } from '../../lib/icons';
import type { ComponentPropsWithRef } from 'react';

export type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover disabled:bg-accent-muted',
  secondary: 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50 disabled:text-zinc-400',
  danger: 'border border-bad-line bg-white text-bad hover:bg-bad-soft disabled:opacity-50',
  ghost: 'text-zinc-700 hover:bg-zinc-100 disabled:text-zinc-400',
};

// Every size meets the 44px touch target on a phone (NFR-09); sm shrinks only on wider screens, for dense toolbars.
const SIZES: Record<Size, string> = {
  sm: 'min-h-11 px-3 text-sm md:min-h-9',
  md: 'min-h-11 px-4',
  lg: 'min-h-13 px-6 text-lg',
};

/** Icons that point somewhere (arrows, chevrons) mirror in RTL; nothing else does. */
export const FLIP = 'rtl:-scale-x-100';

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  /** Shows a spinner and blocks clicks while an action runs. */
  loading?: boolean;
};

export function Button({ variant = 'primary', size = 'md', icon: Icon, loading, disabled, className = '', children, ...rest }: ButtonProps) {
  const Shown = loading ? Loader2 : Icon;
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {Shown && <Shown aria-hidden className={`size-[1.15em] shrink-0 ${loading ? 'animate-spin' : ''}`} />}
      {children}
    </button>
  );
}

/** A square 44px button with only an icon; `label` is what screen readers say and the tooltip shows. */
export function IconButton({
  icon: Icon,
  label,
  variant = 'ghost',
  className = '',
  iconClassName = '',
  ...rest
}: Omit<ComponentPropsWithRef<'button'>, 'children'> & { icon: LucideIcon; label: string; variant?: Variant; iconClassName?: string }) {
  return (
    <button aria-label={label} title={label} className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors ${VARIANTS[variant]} ${className}`} {...rest}>
      <Icon aria-hidden className={`size-5 ${iconClassName}`} />
    </button>
  );
}
