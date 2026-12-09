import type { RecordModel } from 'pocketbase';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Camera, CircleCheck, CircleHelp, Timer, TriangleAlert } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { isAfterClass, isRunning, until, useCountdown, useLatestChallenge, useProtectedFileUrl } from '../lib/useChallenge';
import { useLiveList } from '../lib/useLiveRecords';
import { Badge, Button, ErrorText, FilePicker, Menu, Section } from './ui';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Verdict = 'pending' | 'ok' | 'empty_seat' | 'collision' | 'no_response';

const VERDICT: Record<Verdict, { label: string; dot: string }> = {
  pending: { label: 'ממתין', dot: 'bg-zinc-400' },
  ok: { label: 'תקין', dot: 'bg-green-600' },
  empty_seat: { label: 'מקום ריק', dot: 'bg-red-600' },
  collision: { label: 'שניים באותו מקום', dot: 'bg-amber-500' },
  no_response: { label: 'לא הגיב', dot: 'bg-zinc-700' },
};

interface Props {
  sessionId: string;
  active: boolean;
  presentCount: number;
}

/**
 * Headcount photo → AI count → optional check → live map of taps on the clear photo. Only the photo is offered up front;
 * the visual check appears with the count (as the main action when the numbers don't match), and roll-call and the
 * after-class check wait under "בדיקות נוספות".
 */
export default function VerificationPanel({ sessionId, active, presentCount }: Props) {
  const [headcount, setHeadcount] = useState<RecordModel | null>(null);
  const { run, busy, error } = useAction();
  const challenge = useLatestChallenge(sessionId);
  const left = useCountdown(challenge?.expires_at);
  const running = isRunning(challenge, left);
  const responses = useLiveList<RecordModel>('challenge_responses', pb.filter('challenge = {:c}', { c: challenge?.id ?? '' }), '', !!challenge).items;
  const photoUrl = useProtectedFileUrl(headcount, 'photo');

  useEffect(() => {
    pb.collection('headcounts')
      .getList(1, 1, { filter: pb.filter('session = {:s}', { s: sessionId }), sort: '-created' })
      .then((r) => setHeadcount(r.items[0] ?? null))
      .catch((e) => console.error('headcounts', e));
  }, [sessionId]);

  const onPhoto = (file: File) => {
    const form = new FormData();
    form.set('photo', file);
    return run(async () => {
      const res = await api.upload<{ headcount: { id: string } }>(`/sessions/${sessionId}/headcounts`, form);
      setHeadcount(await pb.collection('headcounts').getOne(res.headcount.id));
    });
  };

  const launch = (type: 'rollcall' | 'visual_ping', afterClass = false) =>
    run(() => api.post(`/sessions/${sessionId}/challenges`, { type, headcountId: type === 'visual_ping' ? headcount?.id : undefined, afterClass }));

  const closeNow = () => challenge && run(() => api.post(`/challenges/${challenge.id}/close`));

  const people: number | null = headcount && headcount.people_count >= 0 ? headcount.people_count : null;
  const boxes: Box[] = headcount?.boxes ?? [];
  const mismatch = people !== null && presentCount > people + Math.max(1, Math.round(people * 0.1));
  const showTaps = challenge?.type === 'visual_ping' && challenge.headcount === headcount?.id;
  const counts = new Map<string, number>();
  for (const r of responses) counts.set(r.verdict, (counts.get(r.verdict) ?? 0) + 1);
  const anyFlagged = !!(counts.get('empty_seat') || counts.get('collision') || counts.get('no_response'));

  // An ended lesson that never had a photo or a check has nothing to show here.
  if (!active && !headcount && !challenge) return null;

  const more = [
    { label: 'קריאת שמות · 30 ש׳', onSelect: () => launch('rollcall'), hidden: !active },
    { label: 'בדיקה אחרי השיעור · 24 שעות', onSelect: () => launch('visual_ping', true), hidden: people === null },
  ];

  return (
    <Section
      title="בדיקת נוכחות"
      actions={active && <FilePicker label="צילום כיתה" icon={Camera} accept="image/*" capture="environment" onFile={onPhoto} busy={busy} variant="secondary" />}
    >
      <div className="flex flex-col gap-4">
        {!headcount && (
          <p className="text-sm text-zinc-600">
            {active ? 'צלמו את הכיתה: ה-AI סופר כמה אנשים בתמונה, ואפשר לבקש מהנוכחים להצביע על המקום שלהם בה.' : 'לא צולמה הכיתה בשיעור הזה.'}
          </p>
        )}

        {headcount &&
          (people === null ? (
            <Callout tone="neutral" icon={CircleHelp}>
              לא הצלחנו לספור אנשים בתמונה. אפשר להריץ קריאת שמות.
            </Callout>
          ) : (
            <Callout tone={mismatch ? 'warn' : 'ok'} icon={mismatch ? TriangleAlert : CircleCheck}>
              <span className="text-lg">
                <b className="tabular-nums">~{people}</b> בתמונה · <b className="tabular-nums">{presentCount}</b> רשומים
              </span>
              <span className="block text-sm">
                {mismatch ? 'יותר רשומים מאנשים בתמונה: ייתכן שמישהו סימן נוכחות מרחוק.' : 'המספרים תואמים.'}{' '}
                <span className="opacity-80">ביטחון {Math.round(headcount.confidence * 100)}%</span>
              </span>
            </Callout>
          ))}

        {running ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="dark" icon={Timer}>
              {isAfterClass(challenge)
                ? `בדיקה אחרי השיעור פתוחה עד ${until(challenge.expires_at)}`
                : `${challenge.type === 'rollcall' ? 'קריאת שמות' : 'בדיקה ויזואלית'} פעילה · ${left} ש׳`}
              {` · ${responses.length} תגובות`}
            </Badge>
            <Button variant="secondary" onClick={closeNow} disabled={busy}>
              סיום עכשיו
            </Button>
          </div>
        ) : (
          (active || people !== null) && (
            <div className="flex flex-wrap items-center gap-2">
              {active && people !== null && (
                <Button variant={mismatch ? 'primary' : 'secondary'} onClick={() => launch('visual_ping')} disabled={busy}>
                  בדיקה ויזואלית · 45 ש׳
                </Button>
              )}
              <Menu label="בדיקות נוספות" variant="ghost" items={more} />
            </div>
          )
        )}
        <ErrorText>{error}</ErrorText>

        {headcount && photoUrl && (
          <details open={showTaps} className="group">
            <summary className="mb-2 min-h-11 content-center text-sm font-medium text-zinc-700">תמונת הכיתה{showTaps && ' והתגובות'}</summary>
            <div className="relative overflow-hidden rounded-xl">
              <img src={photoUrl} alt="תמונת הכיתה" className="block w-full" />
              {boxes.map((b, i) => (
                <span
                  key={i}
                  className="pointer-events-none absolute rounded border-2 border-white/70"
                  style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
                />
              ))}
              {showTaps &&
                responses
                  .filter((r) => r.x >= 0 && r.y >= 0)
                  .map((r) => (
                    <span key={r.id} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%` }}>
                      <span className={`absolute -inset-5 rounded-full opacity-30 blur-md ${VERDICT[r.verdict as Verdict].dot}`} />
                      <span className={`relative block size-4 rounded-full border-2 border-white ${VERDICT[r.verdict as Verdict].dot}`} title={VERDICT[r.verdict as Verdict].label} />
                    </span>
                  ))}
            </div>
          </details>
        )}

        {challenge?.status === 'closed' && responses.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="text-zinc-600">תוצאות הבדיקה האחרונה:</span>
            {(Object.keys(VERDICT) as Verdict[])
              .filter((v) => counts.get(v))
              .map((v) => (
                <span key={v} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={`size-2.5 rounded-full ${VERDICT[v].dot}`} /> {VERDICT[v].label}: <b className="tabular-nums">{counts.get(v)}</b>
                </span>
              ))}
            {anyFlagged && <span className="text-warn">המסומנים מופיעים ברשימה עם "לבדיקה".</span>}
          </div>
        )}
      </div>
    </Section>
  );
}

function Callout({ tone, icon: Icon, children }: { tone: 'ok' | 'warn' | 'neutral'; icon: typeof CircleCheck; children: React.ReactNode }) {
  const cls = { ok: 'border-ok-line bg-ok-soft text-ok', warn: 'border-warn-line bg-warn-soft text-warn', neutral: 'border-zinc-200 bg-zinc-50 text-zinc-700' }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${cls}`}>
      <Icon aria-hidden className="mt-1 size-5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}
