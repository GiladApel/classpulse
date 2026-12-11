import { type FormEvent, useState } from 'react';
import { api } from '../lib/api';
import type { MaterialRecord, PracticeRecord } from '../lib/content';
import { EllipsisVertical, FileText, Link, Pencil, Sparkles, Trash2, Upload } from '../lib/icons';
import { pb } from '../lib/pb';
import { useAction } from '../lib/useAction';
import { useLiveRecords } from '../lib/useLiveRecords';
import { Button, ErrorText, FilePicker, IconButton, inputClass, Menu, Section, useConfirm, usePrompt } from './ui';
import { Bidi } from './ui/Bidi';

/** Lecturer: what students find on the lecture page. Works during and after the lecture. */
export default function LectureContentPanel({ sessionId }: { sessionId: string }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <PracticeManager sessionId={sessionId} />
      <MaterialsManager sessionId={sessionId} />
    </div>
  );
}

/** One busy label per card, so each button shows its own spinner. */
function useTask() {
  const [task, setTask] = useState('');
  const { run, error } = useAction();
  const go = (label: string, fn: () => Promise<unknown>) => {
    setTask(label);
    return run(fn).finally(() => setTask(''));
  };
  return { task, busy: task !== '', error, go };
}

function PracticeManager({ sessionId }: { sessionId: string }) {
  const questions = useLiveRecords<PracticeRecord>('practice_questions', pb.filter('session = {:s}', { s: sessionId }), 'created_at');
  const [text, setText] = useState('');
  const [source, setSource] = useState<'manual' | 'ai'>('manual');
  const [drafts, setDrafts] = useState<string[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const { task, busy, error, go } = useTask();
  const confirm = useConfirm();

  const publish = () =>
    go('save', async () => {
      await api.post(`/sessions/${sessionId}/practice`, { question: text.trim(), source });
      setText('');
      setSource('manual');
    });

  const fromDeck = (file: File) => {
    const form = new FormData();
    form.set('deck', file);
    return go('drafts', async () => {
      const result = (await api.upload<{ drafts: string[] }>(`/sessions/${sessionId}/practice/drafts`, form)).drafts;
      setDrafts(result);
      setPicked(new Set(result.keys()));
    });
  };

  const toggle = (i: number) => setPicked((p) => (p.has(i) ? new Set([...p].filter((x) => x !== i)) : new Set([...p, i])));

  const addPicked = () =>
    go('add', async () => {
      for (const i of [...picked].sort((a, b) => a - b)) await api.post(`/sessions/${sessionId}/practice`, { question: drafts[i], source: 'ai' });
      setDrafts([]);
      setPicked(new Set());
    });

  /** Moves one draft into the text box for editing; the rest stay in the list. */
  const edit = (i: number) => {
    setText(drafts[i]);
    setSource('ai');
    setDrafts(drafts.filter((_, j) => j !== i));
    setPicked(new Set());
  };

  const remove = async (q: PracticeRecord) => {
    if (await confirm({ title: 'למחוק את השאלה?', body: q.question, confirmLabel: 'מחיקה', danger: true })) await go('remove', () => api.del(`/practice/${q.id}`));
  };

  return (
    <Section title="שאלות לתרגול">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-zinc-600">שאלות פתוחות לחזרה על החומר. מופיעות בדף השיעור לכל סטודנטי הקורס.</p>

        {questions.length > 0 && (
          <ol className="flex flex-col divide-y divide-zinc-100">
            {questions.map((q, i) => (
              <li key={q.id} className="flex items-start justify-between gap-2 py-1">
                <span className="py-2.5">
                  {i + 1}. <Bidi>{q.question}</Bidi>
                </span>
                <IconButton icon={Trash2} label={`מחיקת השאלה ${i + 1}`} onClick={() => remove(q)} className="text-bad" />
              </li>
            ))}
          </ol>
        )}

        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={300} placeholder="שאלה חדשה" aria-label="שאלה לתרגול" className={inputClass} />
        <Button loading={task === 'save'} disabled={busy || !text.trim()} onClick={publish}>
          פרסום שאלה
        </Button>
        <FilePicker label="העלאת ההרצאה (PDF): ה-AI יציע 8 שאלות" icon={Sparkles} accept="application/pdf,image/*" onFile={fromDeck} busy={task === 'drafts'} disabled={busy} />
        <p className="text-xs text-zinc-600">עד 50MB. מצגת PowerPoint? שמרו אותה קודם כ-PDF (קובץ ← שמירה בשם ← PDF).</p>
        {task === 'drafts' && (
          <p role="status" className="text-sm text-zinc-600">
            ה-AI קורא את ההרצאה…
          </p>
        )}
        {drafts.length > 0 && (
          <>
            <ul className="flex flex-col gap-2" aria-label="הצעות לשאלות">
              {drafts.map((d, i) => (
                <li key={i} className="flex items-start gap-3 rounded-xl border border-zinc-200 p-3">
                  <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} className="mt-1 size-5 shrink-0 accent-zinc-950" aria-label={`לבחור את "${d}"`} />
                  <p className="flex-1">{d}</p>
                  <IconButton icon={Pencil} label="עריכה" onClick={() => edit(i)} className="-m-2" />
                </li>
              ))}
            </ul>
            <Button loading={task === 'add'} disabled={busy || picked.size === 0} onClick={addPicked}>
              פרסום המסומנות ({picked.size})
            </Button>
          </>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </Section>
  );
}

function MaterialsManager({ sessionId }: { sessionId: string }) {
  const materials = useLiveRecords<MaterialRecord>('materials', pb.filter('session = {:s}', { s: sessionId }), 'added_at');
  const { task, busy, error, go } = useTask();
  const confirm = useConfirm();
  const prompt = usePrompt();

  // Picking a file uploads it at once; the file name becomes its title, which the lecturer can change.
  const addFile = (file: File) => {
    const form = new FormData();
    form.set('file', file);
    return go('file', () => api.upload(`/sessions/${sessionId}/materials`, form));
  };

  const addLink = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    return go('link', async () => {
      await api.post(`/sessions/${sessionId}/materials`, { title: data.get('title'), url: data.get('url') });
      form.reset();
    });
  };

  const rename = async (m: MaterialRecord) => {
    const title = await prompt({ title: 'שינוי כותרת', label: 'כותרת', defaultValue: m.title, confirmLabel: 'שמירה' });
    if (title && title !== m.title) await go('rename', () => api.put(`/materials/${m.id}`, { title }));
  };

  const remove = async (m: MaterialRecord) => {
    if (await confirm({ title: 'למחוק את החומר?', body: m.title, confirmLabel: 'מחיקה', danger: true })) await go('remove', () => api.del(`/materials/${m.id}`));
  };

  return (
    <Section title="חומרים לשיעור">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-zinc-600">שקפים, קוד, תמונות או קישורים. הסטודנטים מורידים אותם מדף השיעור.</p>

        {materials.length > 0 && (
          <ul className="flex flex-col divide-y divide-zinc-100">
            {materials.map((m) => {
              const Icon = m.kind === 'link' ? Link : FileText;
              return (
                <li key={m.id} className="flex items-center justify-between gap-2 py-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon aria-hidden className="size-4 shrink-0 text-zinc-500" />
                    <span className="truncate">{m.title}</span>
                  </span>
                  <Menu
                    icon={EllipsisVertical}
                    iconLabel={`עוד: ${m.title}`}
                    variant="ghost"
                    items={[
                      { label: 'שינוי כותרת', icon: Pencil, onSelect: () => rename(m) },
                      { label: 'מחיקה', icon: Trash2, danger: true, onSelect: () => remove(m) },
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        )}

        <FilePicker label="העלאת קובץ או תמונה" icon={Upload} accept="*/*" onFile={addFile} busy={task === 'file'} disabled={busy} variant="primary" />

        <form onSubmit={addLink} className="flex flex-col gap-2 border-t border-zinc-100 pt-3">
          <input name="url" type="url" required dir="ltr" placeholder="https://…" aria-label="קישור" className={inputClass} />
          <div className="flex gap-2">
            <input name="title" maxLength={200} placeholder="כותרת (לא חובה)" aria-label="כותרת הקישור" className={`${inputClass} flex-1`} />
            <Button type="submit" variant="secondary" icon={Link} loading={task === 'link'} disabled={busy}>
              הוספת קישור
            </Button>
          </div>
        </form>
        <ErrorText>{error}</ErrorText>
      </div>
    </Section>
  );
}
