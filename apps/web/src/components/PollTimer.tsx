import { Timer } from '../lib/icons';
import { useCountdown } from '../lib/useChallenge';

/** Time left on a timed poll (m:ss); nothing for a poll the lecturer closes by hand. */
export default function PollTimer({ closesAt, className = '' }: { closesAt?: string; className?: string }) {
  const left = useCountdown(closesAt || undefined);
  if (!closesAt || left <= 0) return null;
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums ${className}`} aria-label={`נותרו ${left} שניות`}>
      <Timer aria-hidden className="size-[1em]" />
      {/* Digits stay left-to-right inside the Hebrew line, isolated so they never run into the next word. */}
      <bdi dir="ltr">
        {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
      </bdi>
    </span>
  );
}
