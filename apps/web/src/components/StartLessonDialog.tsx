import { type FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { startLesson } from '../lib/lessons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { Button, Dialog, ErrorText, Field, inputClass } from './ui';

export interface LessonCourse {
  id: string;
  code: string;
}

/**
 * Every "start a lesson" button opens this: the next lesson's name ("הרצאה N", N = the course's lessons so far + 1, the
 * server's own rule) is filled in, the lecturer may change it, and "אישור" starts the lesson and opens it.
 */
export default function StartLessonDialog({ course, onClose }: { course?: LessonCourse; onClose: () => void }) {
  const navigate = useNavigate();
  const { run, busy, error, setError } = useAction();
  const [title, setTitle] = useState('');
  const courseId = course?.id;

  useEffect(() => {
    if (!courseId) return;
    setTitle('');
    setError('');
    let current = true;
    pb.collection('sessions')
      .getList(1, 1, { filter: pb.filter('course = {:c}', { c: courseId }), fields: 'id' })
      // An empty name is numbered by the server, so a failed count still starts the lesson.
      .then((r) => current && setTitle((t) => t || `הרצאה ${r.totalItems + 1}`), () => {});
    return () => {
      current = false;
    };
  }, [courseId, setError]);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!course) return;
    run(() => startLesson(course.id, title)).then((s) => s && navigate(`/lesson/${s.id}`));
  };

  return (
    <Dialog open={!!course} onClose={onClose} title={`שיעור חדש ב-${course?.code ?? ''}`}>
      <form onSubmit={submit} className="grid gap-3">
        <Field label="שם השיעור">
          <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="הרצאה N" className={inputClass} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            ביטול
          </Button>
          <Button type="submit" loading={busy}>
            אישור
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
