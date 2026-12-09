import { ClientResponseError } from 'pocketbase';
import { useCallback, useState } from 'react';
import { ApiError } from './api';

/** The Hebrew message to show for any failure: the API's own message for a rule it enforced, a generic one otherwise. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.status >= 500 ? 'תקלה בשרת. נסו שוב בעוד רגע.' : e.message;
  if (e instanceof ClientResponseError && e.status === 0) return 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.';
  if (e instanceof TypeError) return 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.';
  return 'משהו השתבש. נסו שוב.';
}

/**
 * Runs a user action with one busy flag and one error message, so a screen never swallows a failure.
 * `run` resolves to the action's result, or undefined when it failed (the message is then in `error`).
 */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = useCallback(async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (e) {
      console.error(e);
      setError(errorMessage(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);

  return { run, busy, error, setError };
}
