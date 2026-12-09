import { CircleCheck, FileText } from '../lib/icons';
import type { LessonHomework } from '../lib/lessonHomework';
import { Badge } from './ui';

const day = (d: Date) => d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });

/** A lesson's homework at a glance: to hand in (and by when), or handed in. The lecturer sees the due date only. */
export default function HomeworkBadge({ hw, lecturer }: { hw: LessonHomework; lecturer: boolean }) {
  if (!lecturer && hw.handedIn)
    return (
      <Badge tone="ok" icon={CircleCheck}>
        מטלה הוגשה
      </Badge>
    );
  return (
    <Badge tone={lecturer ? 'neutral' : 'warn'} icon={FileText}>
      {lecturer ? 'מטלה' : 'מטלה להגשה'}
      {hw.dueAt && ` · עד ${day(hw.dueAt)}`}
    </Badge>
  );
}
