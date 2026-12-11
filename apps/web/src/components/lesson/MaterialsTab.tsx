import { lazy, useEffect, useState } from 'react';
import type { MaterialRecord, PracticeRecord, RecordingRecord } from '../../lib/content';
import { pb } from '../../lib/pb';
import { useLiveRecords } from '../../lib/useLiveRecords';
import SummaryView from '../SummaryView';
import { BookOpen, FileText, Link } from '../../lib/icons';
import { EmptyState, Section } from '../ui';
import { Bidi } from '../ui/Bidi';

// Lecturer-only, so students never download them.
const RecordingPanel = lazy(() => import('../RecordingPanel'));
const LectureContentPanel = lazy(() => import('../LectureContentPanel'));

/** Summary, files and links, review questions. The lecturer manages them; students read them. */
export default function MaterialsTab({ sessionId, lecturer }: { sessionId: string; lecturer: boolean }) {
  if (lecturer)
    return (
      <>
        <RecordingPanel sessionId={sessionId} />
        <LectureContentPanel sessionId={sessionId} />
      </>
    );
  return <StudentMaterials sessionId={sessionId} />;
}

function StudentMaterials({ sessionId }: { sessionId: string }) {
  const bySession = pb.filter('session = {:s}', { s: sessionId });
  const [summary, setSummary] = useState<RecordingRecord | null>(null);
  const materials = useLiveRecords<MaterialRecord>('materials', bySession, 'added_at');
  const practice = useLiveRecords<PracticeRecord>('practice_questions', bySession, 'created_at');

  useEffect(() => {
    pb.collection('recordings')
      .getFirstListItem<RecordingRecord>(pb.filter('session = {:s} && published = true', { s: sessionId }))
      .then(setSummary, () => setSummary(null));
  }, [sessionId]);

  if (!summary?.summary && materials.length === 0 && practice.length === 0) {
    return (
      <EmptyState icon={BookOpen} title="עוד אין חומרים לשיעור הזה">
        המרצה מוסיף/ה סיכום, קבצים ושאלות לתרגול במהלך השיעור או אחריו.
      </EmptyState>
    );
  }

  return (
    <>
      {summary?.summary && (
        <Section title="סיכום ההרצאה">
          {/* The lecturer's practice questions replace the summary's own review questions, so the page asks once. */}
          <SummaryView summary={practice.length > 0 ? { ...summary.summary, questions: [] } : summary.summary} />
        </Section>
      )}

      {materials.length > 0 && (
        <Section title="חומרים">
          <ul className="-my-2 flex flex-col divide-y divide-zinc-100">
            {materials.map((m) => (
              <li key={m.id} className="py-2">
                <MaterialLink material={m} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {practice.length > 0 && (
        <Section title="שאלות לתרגול">
          <p className="mb-3 text-sm text-zinc-600">שאלות לחזרה על החומר. נסו לענות לעצמכם.</p>
          <ol className="flex list-decimal flex-col gap-2 ps-5">
            {practice.map((q) => (
              <li key={q.id}><Bidi>{q.question}</Bidi></li>
            ))}
          </ol>
        </Section>
      )}
    </>
  );
}

/**
 * Protected files need a short-lived file token in the URL, so it is fetched on click. The tab is opened first,
 * synchronously, because mobile Safari blocks window.open after an await.
 */
function MaterialLink({ material: m }: { material: MaterialRecord }) {
  const open = async () => {
    const tab = window.open('about:blank', '_blank');
    const token = await pb.files.getToken();
    const url = pb.files.getURL(m, m.file, { token });
    if (tab) tab.location.href = url;
    else location.href = url;
  };
  const cls = 'flex min-h-11 items-center gap-2 text-start underline-offset-2 hover:underline';
  return m.kind === 'link' ? (
    <a href={m.url} target="_blank" rel="noopener noreferrer" className={cls}>
      <Link aria-hidden className="size-4 shrink-0 text-zinc-500" />
      {m.title}
    </a>
  ) : (
    <button onClick={open} className={cls}>
      <FileText aria-hidden className="size-4 shrink-0 text-zinc-500" />
      {m.title}
      {m.filename !== m.title && <span className="text-xs text-zinc-600">({m.filename})</span>}
    </button>
  );
}
