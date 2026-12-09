import { useEffect, useState } from 'react';
import { api } from './api';
import { pb } from './pb';

// One /me call per signed-in user, not one per page: every page's top bar asks.
let cached: { userId: string; admin: Promise<boolean> } | null = null;

function isAdmin(): Promise<boolean> {
  const userId = pb.authStore.record?.id ?? '';
  if (cached?.userId !== userId) {
    const admin = api.get<{ admin: boolean }>('/me').then(
      (r) => r.admin,
      (e) => {
        console.error('/me', e);
        cached = null; // ask again on the next page
        return false;
      },
    );
    cached = { userId, admin };
  }
  return cached.admin;
}

/** Admins are configured on the server (ADMIN_EMAILS); the page only asks whether to show the admin link. */
export function useIsAdmin(): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let live = true;
    isAdmin().then((a) => live && setAdmin(a));
    return () => {
      live = false;
    };
  }, []);
  return admin;
}
