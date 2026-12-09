import { Link } from 'react-router';
import { ArrowLeft } from '../lib/icons';
import { LiveDot } from './ui';

/** The one big card at the top of a home screen when a lesson is running: where the student or lecturer goes next. */
export default function LiveLessonLink({ to, label, title, action }: { to: string; label: string; title: string; action: string }) {
  return (
    <Link to={to} className="flex items-center justify-between gap-3 rounded-2xl bg-accent p-5 text-white hover:bg-accent-hover">
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm text-zinc-300">
          <LiveDot /> {label}
        </span>
        <span className="block truncate text-xl font-semibold">{title}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2.5 font-medium text-zinc-950">
        {action}
        {/* Forward points left in a right-to-left page. */}
        <ArrowLeft aria-hidden className="size-4" />
      </span>
    </Link>
  );
}
