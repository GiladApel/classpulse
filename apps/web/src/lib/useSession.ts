import { useEffect, useState } from 'react';
import { pb } from './pb';
import type { CourseRecord, SessionRecord } from './timetable';
import { errorMessage } from './useAction';

export interface LiveSession {
  session: SessionRecord | null;
  course: CourseRecord | undefined;
  /** The lesson is running: students can check in, ask and vote. */
  live: boolean;
  /** The lecturer asked students to hold their questions until after class. */
  questionsPaused: boolean;
  error: string;
}

/** One lesson record, loaded once with its course and kept live, for the lesson page and everything inside it. */
export function useSession(id: string): LiveSession {
  const [session, setSession] = useState<(SessionRecord & { questions_paused?: boolean }) | null>(null);
  const [course, setCourse] = useState<CourseRecord>();
  const [error, setError] = useState('');

  useEffect(() => {
    setSession(null);
    setError('');
    let cancelled = false;
    const col = pb.collection('sessions');
    col
      .getOne<SessionRecord>(id, { expand: 'course' })
      .then((s) => {
        if (cancelled) return;
        setCourse(s.expand?.course as CourseRecord | undefined);
        setSession(s);
      })
      .catch((e) => !cancelled && setError(e?.status === 404 ? 'השיעור לא נמצא' : errorMessage(e)));
    // Realtime events carry the record without its expanded course, which never changes anyway.
    const unsubscribe = col.subscribe<SessionRecord>(id, ({ record }) => !cancelled && setSession(record));
    unsubscribe.catch((e) => console.error('subscribe(sessions)', e));
    return () => {
      cancelled = true;
      unsubscribe.then((fn) => fn()).catch(() => undefined);
    };
  }, [id]);

  return { session, course, live: session?.status === 'active', questionsPaused: !!session?.questions_paused, error };
}
