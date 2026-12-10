import { ChevronDown, type LucideIcon } from '../../lib/icons';
import { useId, useRef } from 'react';
import { Button, IconButton, type Variant } from './Button';

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  hidden?: boolean;
}

/**
 * A small action menu on the HTML popover API: the browser closes it on Esc or an outside click and draws it on top.
 * Without a label the trigger is an icon button (`iconLabel` names it).
 */
export function Menu({
  items,
  label,
  icon,
  iconLabel,
  variant = 'secondary',
}: {
  items: MenuItem[];
  label?: string;
  icon?: LucideIcon;
  iconLabel?: string;
  variant?: Variant;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const shown = items.filter((i) => !i.hidden);
  if (shown.length === 0) return null;

  // Opens under the trigger, aligned to its start edge (the right edge in RTL), and stays on screen.
  // inset-auto: a popover gets inset 0 from the browser, and in RTL a set right wins over our left.
  const place = (e: React.ToggleEvent<HTMLDivElement>) => {
    if (e.newState !== 'open' || !trigger.current) return;
    const r = trigger.current.getBoundingClientRect();
    const m = e.currentTarget;
    const below = r.bottom + 4 + m.offsetHeight <= window.innerHeight;
    m.style.top = `${below ? r.bottom + 4 : Math.max(8, r.top - 4 - m.offsetHeight)}px`;
    m.style.left = `${Math.min(Math.max(8, r.right - m.offsetWidth), window.innerWidth - m.offsetWidth - 8)}px`;
  };

  return (
    <>
      {label ? (
        <Button ref={trigger} variant={variant} icon={icon} popoverTarget={id} aria-haspopup="menu">
          {label}
          <ChevronDown aria-hidden className="size-4" />
        </Button>
      ) : (
        <IconButton ref={trigger} icon={icon!} label={iconLabel ?? ''} variant={variant} popoverTarget={id} aria-haspopup="menu" />
      )}
      <div id={id} popover="auto" role="menu" onToggle={place} className="fixed inset-auto m-0 min-w-44 rounded-xl border border-zinc-200 bg-white p-1 text-zinc-950 shadow-lg">
        {shown.map((item) => (
          <button
            key={item.label}
            role="menuitem"
            popoverTarget={id}
            popoverTargetAction="hide"
            onClick={item.onSelect}
            className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-start hover:bg-zinc-100 ${item.danger ? 'text-bad' : ''}`}
          >
            {item.icon && <item.icon aria-hidden className="size-4 shrink-0" />}
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
