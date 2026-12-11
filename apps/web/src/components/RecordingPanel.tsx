import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { recordingStatus, type RecordingRecord, type Timeline, uploadRecording } from '../lib/content';
import { pb } from '../lib/pb';
import { useLiveRecords } from '../lib/useLiveRecords';
import CoachingReport from './CoachingReport';
import SummaryView from './SummaryView';
import { Film } from '../lib/icons';
import { errorMessage } from '../lib/useAction';
import { Badge, Button, ErrorText, Field, FilePicker, inputClass, Section, Spinner } from './ui';

/** Lecturer: upload the lecture recording (or transcript), follow processing live, review the summary, publish it, and read the report on the lecture. */
export default function RecordingPanel({ sessionId }: { sessionId: string }) {
  const recordings = useLiveRecords<RecordingRecord>('recordings', pb.filter('session = {:s}', { s: sessionId }), 'created_at');
  const latest = [...recordings].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const [offsetMin, setOffsetMin] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [timelineError, setTimelineError] = useState('');
  const [error, setError] = useState('');

  // The timeline depends on the summary's chapters, so fetch it once the summary exists.
  useEffect(() => {
    setTimeline(null);
    setTimelineError('');
    if (latest?.status !== 'done') return;
    api.get<Timeline>(`/recordings/${latest.id}/timeline`).then(setTimeline, (e) => {
      console.error('timeline', e);
      setTimelineError('לא הצלחנו לטעון את ציר הזמן של "הלכתי לאיבוד". רעננו את הדף כדי לנסות שוב.');
    });
  }, [latest?.id, latest?.status]);

  const upload = async (file: File) => {
    setError('');
    setProgress(0);
    try {
      await uploadRecording(sessionId, file, Math.round(offsetMin * 60), setProgress);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setProgress(null);
    }
  };

  const publish = async (published: boolean) => {
    setError('');
    try {
      await api.post(`/recordings/${latest!.id}/publish`, { published });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const busy = progress !== null || (latest && ['uploading', 'queued', 'processing'].includes(latest.status));

  return (
    <>
    <Section
      title="סיכום ההרצאה"
      actions={
        latest?.status === 'done' && (
          <>
            <Badge tone={latest.published ? 'ok' : 'neutral'}>{latest.published ? 'פורסם לסטודנטים' : 'טיוטה: רק אתם רואים'}</Badge>
            <Button variant={latest.published ? 'secondary' : 'primary'} onClick={() => publish(!latest.published)}>
              {latest.published ? 'ביטול פרסום' : 'פרסום לסטודנטים'}
            </Button>
          </>
        )
      }
    >

      {!busy && (
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <Field label="ההקלטה התחילה אחרי פתיחת השיעור (דקות)">
            <input type="number" step="0.5" min={-60} max={300} value={offsetMin} onChange={(e) => setOffsetMin(Number(e.target.value))} className={`${inputClass} w-32`} />
          </Field>
          <FilePicker label={latest ? 'העלאה מחדש' : 'העלאת הקלטה או תמליל'} icon={Film} accept="video/*,audio/*,.vtt,.srt,.txt" onFile={upload} variant="primary" />
          <p className="w-full text-xs text-zinc-600">וידאו/אודיו עד 2GB, או תמליל vtt/srt/txt. ההקלטה עצמה לא נשמרת — רק הסיכום.</p>
        </div>
      )}

      {progress !== null && (
        <div className="mb-3">
          <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
            <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="mt-1 text-sm text-zinc-600">מעלה… {Math.round(progress * 100)}%</p>
        </div>
      )}

      {latest && progress === null && latest.status !== 'done' && (
        <p className={`text-sm ${latest.status === 'failed' ? 'text-bad' : 'text-zinc-600'}`}>
          {latest.status !== 'failed' && <Spinner className="me-2 align-middle" label={recordingStatus(latest)} />}
          {latest.filename} · {recordingStatus(latest)}
          {latest.error && ` — ${latest.error}`}
        </p>
      )}

      <ErrorText>{error || timelineError}</ErrorText>
      {latest?.status === 'done' && latest.summary && <SummaryView summary={latest.summary} timeline={timeline} />}
    </Section>
    {latest?.status === 'done' && <CoachingReport recordingId={latest.id} refreshKey={latest.updated} />}
    </>
  );
}
