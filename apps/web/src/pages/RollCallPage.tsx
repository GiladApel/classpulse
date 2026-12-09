import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import ResultScreen from '../components/ResultScreen';
import { api, ApiError } from '../lib/api';

/** Opened by scanning the roll-call QR: /r/<challengeId>.<window>.<sig> */
export default function RollCallPage() {
  const { token = '' } = useParams();
  const [state, setState] = useState<{ kind: 'sending' } | { kind: 'ok' } | { kind: 'error'; message: string }>({ kind: 'sending' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const challengeId = token.split('.')[0];
    api
      .post(`/challenges/${challengeId}/responses`, { token })
      .then(() => setState({ kind: 'ok' }))
      .catch((e) => setState({ kind: 'error', message: e instanceof ApiError && e.status < 500 ? e.message : 'שגיאת רשת — נסו לסרוק שוב' }));
  }, [token]);

  if (state.kind === 'sending') return <ResultScreen state="busy">מאמת…</ResultScreen>;
  if (state.kind === 'ok') return <ResultScreen state="ok" title="אומת: אתם בכיתה" />;
  return <ResultScreen state="error">{state.message}</ResultScreen>;
}
