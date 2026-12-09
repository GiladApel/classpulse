import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { pb } from '../lib/pb';
import { type ChallengeRecord, isAfterClass, until } from '../lib/useChallenge';
import { ChevronLeft } from '../lib/icons';

type Pending = ChallengeRecord & { expand?: { session?: { title: string } } };

/** Student home: after-class attendance checks still waiting for this student's tap. PB lists only lessons they attended. */
export default function AfterClassChecks() {
  const [pending, setPending] = useState<Pending[]>([]);

  useEffect(() => {
    const userId = pb.authStore.record?.id ?? '';
    const now = new Date().toISOString().replace('T', ' ');
    Promise.all([
      pb.collection('challenges').getFullList<Pending>({ filter: pb.filter("status = 'active' && type = 'visual_ping' && expires_at > {:now}", { now }), expand: 'session' }),
      pb.collection('challenge_responses').getFullList({ filter: pb.filter('student = {:u}', { u: userId }), fields: 'challenge' }),
    ])
      .then(([checks, answered]) => {
        const done = new Set(answered.map((r) => r.challenge as string));
        setPending(checks.filter((c) => isAfterClass(c) && !done.has(c.id)));
      })
      .catch((e) => console.error('after-class checks', e));
  }, []);

  return (
    <>
      {pending.map((c) => (
        <Link key={c.id} to={`/lesson/${c.session}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn-line bg-warn-soft p-4 hover:border-warn">
          <span>
            <span className="block font-semibold text-warn">בדיקת נוכחות: {c.expand?.session?.title ?? 'שיעור'}</span>
            <span className="text-sm text-warn">הקישו על המקום שלכם בתמונת הכיתה, עד {until(c.expires_at)}</span>
          </span>
          <span className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-white px-3 text-sm font-medium text-zinc-950">
            לבדיקה
            <ChevronLeft aria-hidden className="size-4" />
          </span>
        </Link>
      ))}
    </>
  );
}
