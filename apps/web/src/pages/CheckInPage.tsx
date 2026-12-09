import { useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import ResultScreen from '../components/ResultScreen';
import { api, ApiError, type RecordDto } from '../lib/api';
import { getDeviceId, getLocation } from '../lib/device';
import type { CheckInBanner } from './LessonPage';

type State =
  | { kind: 'locating' | 'sending' }
  | { kind: 'done'; record: RecordDto; already: boolean; title: string }
  | { kind: 'error'; message: string }
  | { kind: 'onboarding' };

interface CheckInResponse {
  record: RecordDto;
  alreadyCheckedIn: boolean;
  sessionTitle: string;
}

/** Zero taps: opening the scanned URL checks in immediately, then opens the lesson. */
export default function CheckInPage() {
  const { token = '' } = useParams();
  const [state, setState] = useState<State>({ kind: 'locating' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const location = await getLocation();
      setState({ kind: 'sending' });
      try {
        const res = await api.post<CheckInResponse>('/checkins', { token, deviceId: getDeviceId(), location });
        setState({ kind: 'done', record: res.record, already: res.alreadyCheckedIn, title: res.sessionTitle });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'ONBOARDING_REQUIRED') return setState({ kind: 'onboarding' });
        setState({ kind: 'error', message: e instanceof ApiError && e.status < 500 ? e.message : 'שגיאת רשת — נסו לסרוק שוב' });
      }
    })();
  }, [token]);

  if (state.kind === 'onboarding') return <Navigate to={`/onboarding?next=/c/${token}`} replace />;
  if (state.kind === 'done' && state.record.sessionId) {
    const checkIn: CheckInBanner = { already: state.already, at: state.record.checkedInAt, geoFlag: state.record.geoFlag };
    return <Navigate to={`/lesson/${state.record.sessionId}?tab=forum`} replace state={{ checkIn }} />;
  }

  return state.kind === 'error' ? (
    <ResultScreen state="error" title="הנוכחות לא נרשמה">
      {state.message}
    </ResultScreen>
  ) : (
    <ResultScreen state="busy">{state.kind === 'locating' ? 'מאתר מיקום…' : 'רושם נוכחות…'}</ResultScreen>
  );
}
