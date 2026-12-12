import { type FormEvent, type ReactNode, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { type FeedScope, feedFilter, myVotesFilter, postUrl } from '../lib/feed';
import { ArrowBigUp, CircleCheck, EllipsisVertical, EyeOff, MessagesSquare, Sparkles } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { type PostRecord, useLiveList, useLiveRecords, votesText } from '../lib/useLiveRecords';
import { rememberMyPost, useMyPosts } from '../lib/myPosts';
import { Badge, Button, EmptyState, ErrorText, IconButton, inputClass, Menu, type MenuItem, Section, Skeleton, Spinner } from './ui';
import { Bidi } from './ui/Bidi';

type Order = 'top' | 'new';

/** Open questions first; among them the most upvoted (or the newest); answered ones last. */
function useSorted(posts: PostRecord[], order: Order) {
  return useMemo(
    () =>
      [...posts].sort(
        (a, b) =>
          Number(a.answered) - Number(b.answered) || (order === 'top' ? b.votes - a.votes : 0) || b.posted_at.localeCompare(a.posted_at) * (order === 'new' ? 1 : -1),
      ),
    [posts, order],
  );
}

function OrderSwitch({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  return (
    <div role="radiogroup" aria-label="סדר השאלות" className="inline-flex rounded-xl bg-zinc-100 p-1 text-sm">
      {(['top', 'new'] as const).map((o) => (
        <button
          key={o}
          role="radio"
          aria-checked={order === o}
          onClick={() => onChange(o)}
          className={`min-h-11 rounded-lg px-3 font-medium md:min-h-9 ${order === o ? 'bg-white shadow-sm' : 'text-zinc-600 hover:text-zinc-950'}`}
        >
          {o === 'top' ? 'הכי מבוקשות' : 'חדשות'}
        </button>
      ))}
    </div>
  );
}

const author = (p: PostRecord) => (p.anonymous ? 'אנונימי' : p.display_name);

function Answer({ text }: { text: string }) {
  return (
    <p className="mt-2 rounded-xl border border-ok-line bg-ok-soft px-3 py-2 text-sm whitespace-pre-wrap break-words text-zinc-900">
      <span className="font-semibold text-ok">תשובת המרצה: </span>
      <Bidi>{text}</Bidi>
    </p>
  );
}

/**
 * Questions with the lecturer's answers, of a lesson or of the course forum. Course members post and upvote in a lesson
 * while it is live, and in the course forum at any time (`canPost`).
 */
export function Feed({ scope, canPost, pausedNote = false }: { scope: FeedScope; canPost: boolean; pausedNote?: boolean }) {
  const userId = pb.authStore.record?.id ?? '';
  const course = 'courseId' in scope;
  const { items: posts, loading, error: loadError, retry } = useLiveList<PostRecord>('feed_posts', feedFilter(scope));
  const myVotes = useLiveRecords<PostRecord & { post: string }>('post_votes', myVotesFilter(scope, userId));
  const voted = useMemo(() => new Set(myVotes.map((v) => v.post)), [myVotes]);
  const myPosts = useMyPosts();
  const [anonymous, setAnonymous] = useState(true);
  const [order, setOrder] = useState<Order>('top');
  const sorted = useSorted(posts, order);
  const { run, busy, error } = useAction();

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const text = new FormData(form).get('text');
    run(async () => {
      const post = await api.post<{ id: string }>(postUrl(scope), { text, anonymous });
      rememberMyPost(post.id);
      form.reset();
    });
  };

  return (
    <Section title={course ? 'פורום הקורס' : 'שאלות מהכיתה'} actions={posts.length > 1 && <OrderSwitch order={order} onChange={setOrder} />}>
      <div className="flex flex-col gap-3">
        {pausedNote && (
          <p className="rounded-xl border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn">המרצה ביקש לשאול אחרי השיעור: בפורום של הקורס או בהערות על השיעור.</p>
        )}
        {canPost && (
          <form onSubmit={submit} className="flex flex-col gap-2">
            <textarea name="text" required maxLength={500} rows={2} placeholder={course ? 'שאלה לקורס…' : 'שאלה, הערה או הצעה למרצה…'} aria-label="השאלה שלך" className={inputClass} />
            <div className="flex items-center justify-between gap-2">
              <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-700">
                <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="size-5 accent-zinc-950" />
                <EyeOff aria-hidden className="size-4" />
                אנונימי
              </label>
              <Button type="submit" loading={busy}>
                שליחה
              </Button>
            </div>
          </form>
        )}
        <ErrorText>{error}</ErrorText>
        <ErrorText onRetry={retry}>{loadError}</ErrorText>
        {loading ? (
          <Skeleton />
        ) : sorted.length === 0 ? (
          <EmptyState icon={MessagesSquare} title={canPost ? 'עוד אין שאלות' : 'לא נשאלו שאלות'}>
            {canPost ? 'תהיו הראשונים. שאלה אנונימית לא מראה למרצה מי שאל.' : undefined}
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-zinc-100">
            {sorted.map((p) => {
              const mine = voted.has(p.id);
              const own = myPosts.has(p.id);
              return (
                <li key={p.id} className={`flex items-start gap-3 py-3 ${p.answered ? 'opacity-70' : ''}`}>
                  <button
                    onClick={() => run(() => api.post(`/posts/${p.id}/votes`))}
                    disabled={!canPost || mine || own}
                    aria-label={own ? 'השאלה שלך: אי אפשר להצביע לה' : 'גם אני'}
                    title={own ? 'השאלה שלך' : undefined}
                    aria-pressed={mine}
                    className={`flex min-h-12 min-w-12 shrink-0 flex-col items-center justify-center rounded-xl border text-sm tabular-nums transition-colors ${
                      mine ? 'border-accent bg-accent text-white' : 'border-zinc-200 enabled:hover:bg-zinc-100 disabled:text-zinc-500'
                    }`}
                  >
                    <ArrowBigUp aria-hidden className="size-5" fill={mine ? 'currentColor' : 'none'} />
                    <span>{p.votes}</span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap break-words"><Bidi>{p.text}</Bidi></p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500">
                      {author(p)}
                      {own && ' · השאלה שלך'}
                      {p.answered && (
                        <Badge tone="ok" icon={CircleCheck}>
                          נענה
                        </Badge>
                      )}
                    </p>
                    {p.answer && <Answer text={p.answer} />}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Section>
  );
}

interface Theme {
  title: string;
  summary: string;
  postIds: string[];
}

/**
 * The lecturer's view of a forum (a lesson's or the course's): answer and mark answered. The rarer actions (for a
 * lesson: group into themes, plus the caller's `more`) sit in one menu; `status` is shown next to the title.
 */
export function FeedBoard({ scope, more = [], status, className }: { scope: FeedScope; more?: MenuItem[]; status?: ReactNode; className?: string }) {
  const sessionId = 'sessionId' in scope ? scope.sessionId : '';
  const { items: posts, loading, error: loadError, retry } = useLiveList<PostRecord>('feed_posts', feedFilter(scope));
  const [themes, setThemes] = useState<Theme[] | null>(null);
  const [order, setOrder] = useState<Order>('top');
  const [answering, setAnswering] = useState('');
  const [draft, setDraft] = useState('');
  const byId = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);
  const sorted = useSorted(posts, order);
  const open = posts.filter((p) => !p.answered).length;
  const { run, busy, error } = useAction();
  const grouping = useAction();

  const setAnswered = (p: PostRecord) => run(() => api.post(`/posts/${p.id}/answered`, { answered: !p.answered }));
  const saveAnswer = (p: PostRecord) => run(() => api.post(`/posts/${p.id}/answer`, { text: draft }).then(() => setAnswering('')));
  const cluster = () => grouping.run(async () => setThemes((await api.post<{ themes: Theme[] }>(`/sessions/${sessionId}/themes`)).themes));
  const items: MenuItem[] = [{ label: 'קיבוץ לנושאים', icon: Sparkles, onSelect: cluster, hidden: !sessionId || open < 2 }, ...more];

  return (
    <Section
      className={className}
      title={
        <>
          {sessionId ? 'שאלות מהכיתה' : 'פורום הקורס'} <span className="text-sm font-normal text-zinc-600">({open === 1 ? 'שאלה פתוחה אחת' : `${open} פתוחות`})</span> {status}
        </>
      }
      actions={
        <>
          {posts.length > 1 && <OrderSwitch order={order} onChange={setOrder} />}
          <Menu icon={EllipsisVertical} iconLabel="עוד: שאלות" variant="ghost" items={items} />
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ErrorText>{error || grouping.error}</ErrorText>
        {grouping.busy && <Spinner label="מקבץ לנושאים…" />}
        <ErrorText onRetry={retry}>{loadError}</ErrorText>

        {themes && (
          <div className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Sparkles aria-hidden className="size-4" />
                נושאים חוזרים
              </p>
              <Button variant="ghost" size="sm" onClick={() => setThemes(null)}>
                סגירה
              </Button>
            </div>
            {themes.map((t) => (
              <div key={t.title}>
                <p className="font-medium">
                  {t.title} <span className="text-xs text-zinc-500">({t.postIds.reduce((n, id) => n + 1 + (byId.get(id)?.votes ?? 0), 0)} סטודנטים)</span>
                </p>
                {t.summary && <p className="text-sm text-zinc-700">{t.summary}</p>}
              </div>
            ))}
          </div>
        )}

        {loading ? (
          <Skeleton />
        ) : sorted.length === 0 ? (
          <EmptyState icon={MessagesSquare} title="עוד אין שאלות">
            {sessionId ? 'שאלות מהטלפונים של הסטודנטים יופיעו כאן, עם מספר ההצבעות שלהן.' : undefined}
          </EmptyState>
        ) : (
          <ul className="flex max-h-[36rem] flex-col divide-y divide-zinc-100 overflow-y-auto">
            {sorted.map((p) => (
              <li key={p.id} className={`flex items-start gap-3 py-3 ${p.answered && answering !== p.id ? 'opacity-60' : ''}`}>
                <span className="flex min-w-12 shrink-0 flex-col items-center rounded-xl bg-zinc-100 px-2 py-1 text-sm tabular-nums" aria-label={votesText(p.votes)}>
                  <ArrowBigUp aria-hidden className="size-4" />
                  {p.votes}
                </span>
                <div className="min-w-0 flex-1">
                  {/* The question itself opens its answer box, so a long list carries one small button per row, not two. */}
                  <button
                    onClick={() => {
                      setDraft(p.answer ?? '');
                      setAnswering(p.id);
                    }}
                    className="-m-1 block min-h-11 w-[calc(100%+0.5rem)] rounded-lg p-1 text-start hover:bg-zinc-50"
                  >
                    <span className="block whitespace-pre-wrap break-words"><Bidi>{p.text}</Bidi></span>
                    <span className="block text-xs text-zinc-500">
                      {author(p)} · <span className="underline underline-offset-2">{p.answer ? 'עריכת תשובה' : 'כתיבת תשובה'}</span>
                    </span>
                  </button>
                  {p.answer && answering !== p.id && <Answer text={p.answer} />}
                  {answering === p.id && (
                    <div className="mt-2 flex flex-col gap-2">
                      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={2000} autoFocus aria-label="תשובה" className={inputClass} />
                      <div className="flex gap-2">
                        <Button loading={busy} onClick={() => saveAnswer(p)}>
                          שמירת תשובה
                        </Button>
                        <Button variant="ghost" onClick={() => setAnswering('')}>
                          ביטול
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
                <IconButton
                  icon={CircleCheck}
                  label={p.answered ? `החזרה לפתוחות: ${p.text.slice(0, 40)}` : `נענתה: ${p.text.slice(0, 40)}`}
                  variant="ghost"
                  onClick={() => setAnswered(p)}
                  className={p.answered ? 'text-ok' : ''}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}
