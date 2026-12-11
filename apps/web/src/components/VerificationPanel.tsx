import type { RecordModel } from 'pocketbase';
import { type MouseEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { Camera, Check, CircleCheck, CircleHelp, Pencil, RotateCw, Timer, TriangleAlert, X } from '../lib/icons';
import { pb } from '../lib/pb';
import { type Box, boxAt, boxBetween, boxUnder } from '../lib/photoBoxes';
import { useAction } from '../lib/useAction';
import { isAfterClass, isRunning, until, useCountdown, useLatestChallenge, useProtectedFileUrl } from '../lib/useChallenge';
import { useLiveList, useLiveRecords } from '../lib/useLiveRecords';
import { Badge, Button, ErrorText, FilePicker, IconButton, Section } from './ui';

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

/** A press that moves less than this many pixels is a tap, not a drag. */
const DRAG_PX = 8;

interface HeadcountResponse {
  aiBusy: boolean;
  countedBy: 'ai' | 'faces' | null;
}

/**
 * Class photo → AI count (the lecturer can fix its boxes) → optional visual check → live map of taps on the clear photo.
 * The visual check is the main action when the numbers don't match; the after-class check runs on the same photo.
 */
export default function VerificationPanel({ sessionId, active, presentCount }: Props) {
  const [editing, setEditing] = useState<Box[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<Box | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  // 'faces': the model was unavailable and the server's face detector counted (people looking down are missed).
  const [countedBy, setCountedBy] = useState<'ai' | 'faces' | null>(null);
  const press = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const { run, busy, error } = useAction();
  const challenge = useLatestChallenge(sessionId);
  const left = useCountdown(challenge?.expires_at);
  const running = isRunning(challenge, left);
  const responses = useLiveList<RecordModel>('challenge_responses', pb.filter('challenge = {:c}', { c: challenge?.id ?? '' }), '', !!challenge).items;
  // Live, so a count that arrives late (a slow AI service, a retry) or a fix from another screen shows up by itself.
  const headcounts = useLiveRecords<RecordModel>('headcounts', pb.filter('session = {:s}', { s: sessionId }));
  const headcount = headcounts.reduce<RecordModel | null>((latest, h) => (!latest || h.created > latest.created ? h : latest), null);
  const photoUrl = useProtectedFileUrl(headcount, 'photo');

  const onPhoto = (file: File) => {
    const form = new FormData();
    form.set('photo', file);
    setEditing(null);
    return run(async () => {
      const res = await api.upload<HeadcountResponse>(`/sessions/${sessionId}/headcounts`, form);
      setAiBusy(res.aiBusy);
      setCountedBy(res.countedBy);
    });
  };

  const detectAgain = async () => {
    if (!headcount) return;
    const res = await run(() => api.post<HeadcountResponse>(`/headcounts/${headcount.id}/detect`));
    if (res) {
      setAiBusy(false);
      setCountedBy(res.countedBy);
    }
  };

  const launch = (afterClass = false) => run(() => api.post(`/sessions/${sessionId}/challenges`, { type: 'visual_ping', headcountId: headcount?.id, afterClass }));

  const closeNow = () => challenge && run(() => api.post(`/challenges/${challenge.id}/close`));

  const people: number | null = headcount && headcount.people_count >= 0 ? headcount.people_count : null;
  const boxes: Box[] = editing ?? headcount?.boxes ?? [];
  const mismatch = people !== null && presentCount > people + Math.max(1, Math.round(people * 0.1));
  const usedByCheck = !!headcount && challenge?.headcount === headcount.id;
  const showTaps = usedByCheck;
  const markedByHand = !!headcount && headcount.confidence >= 1;
  const counts = new Map<string, number>();
  for (const r of responses) counts.set(r.verdict, (counts.get(r.verdict) ?? 0) + 1);
  const anyFlagged = !!(counts.get('empty_seat') || counts.get('collision') || counts.get('no_response'));

  // An ended lesson that never had a photo or a check has nothing to show here.
  if (!active && !headcount && !challenge) return null;

  const startEditing = () => {
    setEditing([...(headcount?.boxes ?? [])]);
    setSelected(null);
  };
  const stopEditing = () => {
    setEditing(null);
    setSelected(null);
  };
  const saveBoxes = async () => {
    if (!headcount || !editing) return;
    const ok = await run(() => api.put(`/headcounts/${headcount.id}/boxes`, { boxes: editing }));
    if (ok !== undefined) stopEditing();
  };
  // A tap adds a box sized for that spot (or selects the box under it); a drag draws a box of its own size.
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { px: e.clientX, py: e.clientY, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const pressPhoto = (e: PointerEvent<HTMLDivElement>) => {
    if (!editing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = at(e);
  };
  const dragPhoto = (e: PointerEvent<HTMLDivElement>) => {
    const start = press.current;
    if (!start) return;
    const p = at(e);
    if (Math.hypot(p.px - start.px, p.py - start.py) >= DRAG_PX) setDraft(boxBetween(start, p));
  };
  const releasePhoto = (e: PointerEvent<HTMLDivElement>) => {
    const start = press.current;
    press.current = null;
    setDraft(null);
    if (!start || !editing) return;
    const p = at(e);
    if (Math.hypot(p.px - start.px, p.py - start.py) >= DRAG_PX) {
      const drawn = boxBetween(start, p);
      if (drawn.w > 0.005 && drawn.h > 0.005) setEditing([...editing, drawn]);
      return setSelected(null);
    }
    const hit = boxUnder(start.x, start.y, editing);
    if (hit >= 0) return setSelected(hit === selected ? null : hit);
    const aspect = img.current?.naturalWidth && img.current.naturalHeight ? img.current.naturalWidth / img.current.naturalHeight : 4 / 3;
    setEditing([...editing, boxAt(start.x, start.y, editing, aspect)]);
    setSelected(null);
  };
  const cancelPress = () => {
    press.current = null;
    setDraft(null);
  };
  const removeSelected = (e: MouseEvent) => {
    e.stopPropagation();
    if (editing && selected !== null) setEditing(editing.filter((_, i) => i !== selected));
    setSelected(null);
  };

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
              {aiBusy ? 'שירות ה-AI עמוס כרגע ולא ספר את האנשים. נסו שוב בעוד דקה, או סמנו אותם בעצמכם בתמונה למטה.' : 'לא הצלחנו לספור אנשים בתמונה. אפשר לנסות שוב, לסמן אותם בעצמכם בתמונה למטה, או לצלם שוב.'}
              {photoUrl && !usedByCheck && !editing && (
                <Button size="sm" variant="secondary" icon={RotateCw} onClick={detectAgain} loading={busy} className="mt-2 flex">
                  ניסיון חוזר
                </Button>
              )}
            </Callout>
          ) : (
            <Callout tone={mismatch ? 'warn' : 'ok'} icon={mismatch ? TriangleAlert : CircleCheck}>
              <span className="text-lg">
                <b className="tabular-nums">
                  {markedByHand ? '' : '~'}
                  {people}
                </b>{' '}
                בתמונה · <b className="tabular-nums">{presentCount}</b> רשומים
              </span>
              <span className="block text-sm">
                {mismatch ? 'יותר רשומים מאנשים בתמונה: ייתכן שמישהו סימן נוכחות מרחוק.' : 'המספרים תואמים.'}{' '}
                <span className="opacity-80">{markedByHand ? 'סומן ידנית' : countedBy === 'faces' ? 'ספירת פנים' : `ביטחון ${Math.round(headcount.confidence * 100)}%`}</span>
              </span>
              {countedBy === 'faces' && !markedByHand && (
                <span className="mt-1 block text-sm">שירות ה-AI לא היה זמין, אז ספרנו פנים בתמונה. מי שהסתכל למטה לא נספר: בדקו את הריבועים והוסיפו את מי שחסר.</span>
              )}
            </Callout>
          ))}

        {running ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="dark" icon={Timer}>
              {isAfterClass(challenge) ? `בדיקה אחרי השיעור פתוחה עד ${until(challenge.expires_at)}` : `בדיקה ויזואלית פעילה · ${left} ש׳`}
              {` · ${responses.length} תגובות`}
            </Badge>
            <Button variant="secondary" onClick={closeNow} disabled={busy}>
              סיום עכשיו
            </Button>
          </div>
        ) : (
          people !== null &&
          !editing && (
            <div className="flex flex-wrap items-center gap-2">
              {active && (
                <Button variant={mismatch ? 'primary' : 'secondary'} onClick={() => launch()} disabled={busy}>
                  בדיקה ויזואלית · 45 ש׳
                </Button>
              )}
              <Button variant={active ? 'ghost' : 'secondary'} onClick={() => launch(true)} disabled={busy}>
                בדיקה אחרי השיעור · 24 שעות
              </Button>
            </div>
          )
        )}
        <ErrorText>{error}</ErrorText>

        {headcount && photoUrl && (
          <details open={showTaps || !!editing || people === null} className="group">
            <summary className="mb-2 min-h-11 content-center text-sm font-medium text-zinc-700">תמונת הכיתה{showTaps && ' והתגובות'}</summary>
            {!usedByCheck && !running && (
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {editing ? (
                  <>
                    <p className="text-sm text-zinc-700">
                      <b className="tabular-nums">{editing.length}</b> מסומנים. הקישו על אדם בלי ריבוע כדי להוסיף, גררו כדי לצייר ריבוע בגודל שלכם, או הקישו על ריבוע כדי להסיר אותו.
                    </p>
                    <span className="flex gap-2">
                      <Button size="sm" icon={Check} onClick={saveBoxes} loading={busy}>
                        שמירה
                      </Button>
                      <Button size="sm" variant="secondary" onClick={stopEditing}>
                        ביטול
                      </Button>
                    </span>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" icon={Pencil} onClick={startEditing}>
                    {people === null ? 'סימון האנשים בתמונה' : 'תיקון הזיהוי'}
                  </Button>
                )}
              </div>
            )}
            <div className="flex justify-center">
            <div
              className={`relative w-fit max-w-full overflow-hidden rounded-xl ${editing ? 'cursor-crosshair touch-none' : ''}`}
              onPointerDown={pressPhoto}
              onPointerMove={dragPhoto}
              onPointerUp={releasePhoto}
              onPointerCancel={cancelPress}
              data-testid="class-photo"
            >
              {/* Capped so the photo never fills the whole tab; the boxes are placed in % of this wrapper, which hugs the image. */}
              <img ref={img} src={photoUrl} alt="תמונת הכיתה" className="block max-h-[55vh] w-auto max-w-full select-none" draggable={false} />
              {boxes.map((b, i) => (
                <span
                  key={i}
                  className={`pointer-events-none absolute rounded border-2 ${
                    selected === i ? 'border-amber-400 bg-amber-400/25' : editing ? 'border-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]' : 'border-white/70'
                  }`}
                  style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
                />
              ))}
              {draft && (
                <span
                  className="pointer-events-none absolute rounded border-2 border-dashed border-amber-400 bg-amber-400/15"
                  style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }}
                />
              )}
              {editing && selected !== null && editing[selected] && (
                <IconButton
                  icon={X}
                  label="הסרת הריבוע"
                  variant="danger"
                  onClick={removeSelected}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute -translate-x-1/2 -translate-y-1/2 shadow"
                  style={{ left: `${(editing[selected].x + editing[selected].w / 2) * 100}%`, top: `${editing[selected].y * 100}%` }}
                />
              )}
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
            {anyFlagged && <span className="text-warn">המסומנים מופיעים ברשימה עם "לבדיקה". אחרי שבדקתם מולם, "אישור נוכחות" בתפריט של השורה מוריד את הסימון.</span>}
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
