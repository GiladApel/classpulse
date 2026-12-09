import { useState } from 'react';
import { Link } from 'react-router';
import { type CourseRecord, DAYS, DAYS_SHORT, type SlotRecord } from '../lib/timetable';
import { Badge, LiveDot } from './ui';

interface Props {
  slots: SlotRecord[];
  courseById: Map<string, CourseRecord>;
  /** Courses with a lesson running right now. */
  liveCourses: Set<string>;
  linkFor: (courseId: string) => string;
}

/** The week's lessons: Sunday to Friday side by side on a computer, one day at a time on a phone. */
export default function Timetable({ slots, courseById, liveCourses, linkFor }: Props) {
  const today = new Date().getDay();
  const [day, setDay] = useState(today === 6 ? 0 : today);
  const days = slots.some((s) => s.weekday === 6) ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5];
  const onDay = (d: number) => slots.filter((s) => s.weekday === d).sort((a, b) => a.starts.localeCompare(b.starts));

  if (slots.length === 0) return <p className="text-sm text-zinc-600">עוד לא נקבעה מערכת שעות לקורסים שלך.</p>;

  const card = (s: SlotRecord) => {
    const course = courseById.get(s.course);
    const live = liveCourses.has(s.course);
    return (
      <Link
        key={s.id}
        to={linkFor(s.course)}
        className={`flex flex-col gap-0.5 rounded-xl border p-2.5 text-sm transition-colors hover:border-accent ${live ? 'border-2 border-ok bg-ok-soft' : 'border-zinc-200 bg-white'}`}
      >
        <span className="flex items-center justify-between gap-1">
          <bdi dir="ltr" className="tabular-nums text-zinc-600">
            {s.starts}–{s.ends}
          </bdi>
          {live && (
            <Badge tone="ok">
              <LiveDot /> עכשיו
            </Badge>
          )}
        </span>
        <span className="font-semibold text-zinc-950">{course?.code}</span>
        <span className="truncate text-zinc-700">{course?.name}</span>
        {s.room && <span className="text-xs text-zinc-600">חדר {s.room}</span>}
      </Link>
    );
  };

  return (
    <>
      {/* Phone: a strip of days, then the chosen day. */}
      <div className="md:hidden">
        <div role="tablist" className="mb-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => (
            <button
              key={d}
              role="tab"
              aria-selected={d === day}
              aria-label={`יום ${DAYS[d]}`}
              onClick={() => setDay(d)}
              className={`relative min-h-11 rounded-xl text-sm font-medium ${d === day ? 'bg-accent text-white' : 'bg-white text-zinc-700 ring-1 ring-zinc-200'}`}
            >
              {DAYS_SHORT[d]}
              {onDay(d).length > 0 && d !== day && <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-zinc-950" />}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2">{onDay(day).length ? onDay(day).map(card) : <p className="py-4 text-center text-sm text-zinc-600">אין שיעורים ביום {DAYS[day]}.</p>}</div>
      </div>

      {/* Computer: the whole week. */}
      <div className="hidden gap-2 md:grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
        {days.map((d) => (
          <div key={d} className="flex min-w-0 flex-col gap-2">
            <div className={`rounded-lg py-1 text-center text-sm font-semibold ${d === today ? 'bg-accent text-white' : 'text-zinc-600'}`}>{DAYS[d]}</div>
            {onDay(d).map(card)}
          </div>
        ))}
      </div>
    </>
  );
}
