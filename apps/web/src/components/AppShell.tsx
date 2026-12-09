import { ArrowLeft, LogOut, ShieldCheck, UserRound } from '../lib/icons';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { pb, useUser } from '../lib/pb';
import { useIsAdmin } from '../lib/useIsAdmin';
import { FLIP, Menu } from './ui';

/** Every screen except the projector: a light top bar (back, home, admin, the signed-in user's menu) over the page content. */
export default function AppShell({ back, wide = false, children }: { back?: string; wide?: boolean; children: ReactNode }) {
  const user = useUser();
  const admin = useIsAdmin();
  const role = user?.role === 'lecturer' ? 'מרצה' : 'סטודנט/ית';

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-2 md:px-4">
          <div className="flex min-w-0 items-center gap-1">
            {back && (
              <Link to={back} aria-label="חזרה" title="חזרה" className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-zinc-100">
                <ArrowLeft aria-hidden className={`size-5 ${FLIP}`} />
              </Link>
            )}
            <Link to="/" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-bold tracking-tight hover:bg-zinc-100">
              <img src="/icon.svg" alt="" className="size-7" />
              ClassPulse
            </Link>
          </div>
          <div className="flex min-w-0 items-center gap-1">
            {admin && (
              <Link to="/admin" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium hover:bg-zinc-100">
                <ShieldCheck aria-hidden className="size-4" />
                ניהול משתמשים
              </Link>
            )}
            {user && (
              <Menu
                variant="ghost"
                icon={UserRound}
                label={user.name?.split(' ')[0] || role}
                items={[{ label: `יציאה (${user.name} · ${role})`, icon: LogOut, onSelect: () => pb.authStore.clear() }]}
              />
            )}
          </div>
        </div>
      </header>
      <main className={`mx-auto flex w-full ${wide ? 'max-w-5xl' : 'max-w-3xl'} flex-col gap-4 p-4 md:p-6`}>{children}</main>
    </div>
  );
}
