import { type KeyboardEvent, type ReactNode, useRef } from 'react';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  /** Small marker after the label, e.g. a live dot or a count. */
  badge?: ReactNode;
}

const tabId = (id: string) => `tab-${id}`;
const panelId = (id: string) => `panel-${id}`;

/** One row of tabs under the page title; on a phone they share the width (a last resort: the row scrolls sideways). Arrow keys move between tabs (WAI-ARIA tabs). */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: TabItem<T>[]; value: T; onChange: (id: T) => void; label?: string }) {
  const list = useRef<HTMLDivElement>(null);

  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    // In RTL the next tab is to the left.
    const step = { ArrowLeft: 1, ArrowRight: -1, Home: -i, End: tabs.length - 1 - i }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    onChange(next.id);
    list.current?.querySelector<HTMLButtonElement>(`#${tabId(next.id)}`)?.focus();
  };

  return (
    <div ref={list} role="tablist" aria-label={label} onKeyDown={onKey} className="-mx-1 flex gap-1 overflow-x-auto border-b border-zinc-200 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            id={tabId(t.id)}
            role="tab"
            aria-selected={on}
            aria-controls={panelId(t.id)}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`-mb-px flex min-h-11 flex-1 shrink-0 items-center justify-center gap-1.5 border-b-2 px-2 font-medium whitespace-nowrap transition-colors max-[380px]:gap-1 max-[380px]:px-1 max-[380px]:text-sm sm:flex-none sm:px-4 ${
              on ? 'border-accent text-zinc-950' : 'border-transparent text-zinc-600 hover:text-zinc-950'
            }`}
          >
            {t.label}
            {t.badge}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ id, children, className = '' }: { id: string; children: ReactNode; className?: string }) {
  return (
    <div role="tabpanel" id={panelId(id)} aria-labelledby={tabId(id)} className={className}>
      {children}
    </div>
  );
}
