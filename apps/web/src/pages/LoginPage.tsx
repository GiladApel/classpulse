import { type FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, Card, ErrorText, Field, inputClass, Screen, usePrompt } from '../components/ui';
import { Check } from '../lib/icons';
import { chromeIntent, inAppBrowser, isAndroid } from '../lib/inAppBrowser';
import { pb } from '../lib/pb';

// Shared accounts for /login?demo=1, so a visitor can try the site without Google. Public on purpose: they own only the demo course.
const DEMO_PASSWORD = 'classpulse-demo';
const DEMO = { lecturer: 'try.lecturer@classpulse.test', student: 'try.student5@classpulse.test' };

export default function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = params.get('next') ?? '/';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const embedded = inAppBrowser();
  const demo = params.get('demo') === '1';

  const prompt = usePrompt();
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      // No clipboard access (some in-app browsers): show the link selected, to copy by hand.
      await prompt({ title: 'העתיקו את הקישור', label: 'הקישור', defaultValue: location.href, confirmLabel: 'סגירה' });
    }
  };

  const done = () => navigate(next, { replace: true });

  const google = async () => {
    setError('');
    setBusy(true);
    try {
      await pb.collection('users').authWithOAuth2({ provider: 'google' });
      done();
    } catch {
      setError(embedded ? `Google לא מאפשר התחברות מתוך ${embedded}. פתחו את הקישור בדפדפן (הוראות למעלה).` : 'ההתחברות עם Google נכשלה. אם לא נפתח חלון של Google, אפשרו חלונות קופצים ונסו שוב.');
    } finally {
      setBusy(false);
    }
  };

  const signIn = async (email: string, password: string) => {
    setError('');
    setBusy(true);
    try {
      await pb.collection('users').authWithPassword(email, password);
      done();
    } catch {
      setError('אימייל או סיסמה שגויים');
    } finally {
      setBusy(false);
    }
  };

  const withPassword = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void signIn(String(form.get('email')), String(form.get('password')));
  };

  return (
    <Screen>
      <div className="flex flex-col items-center gap-3 text-center">
        <img src="/icon.svg" alt="" className="size-14" />
        <h1 className="text-3xl font-bold">ClassPulse</h1>
        <p className="text-zinc-600">נכנסים עם חשבון Google. הקורסים שהמרצה רשם אתכם אליהם לפי המייל יופיעו מיד.</p>
      </div>
      {embedded && (
        <div className="flex flex-col gap-2 rounded-2xl border border-warn-line bg-warn-soft p-5">
          <p className="font-semibold text-warn">הקישור נפתח בתוך {embedded}</p>
          <p className="text-sm text-warn">
            Google לא מאפשר להתחבר מכאן. {isAndroid() ? 'פתחו את האתר ב-Chrome:' : 'הקישו על ⋯ או על סמל המצפן ובחרו "פתיחה ב-Safari", או העתיקו את הקישור והדביקו אותו ב-Safari.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {isAndroid() && (
              <a href={chromeIntent()} className="inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-medium text-white hover:bg-accent-hover">
                פתיחה ב-Chrome
              </a>
            )}
            <Button variant="secondary" icon={copied ? Check : undefined} onClick={copyLink}>
              {copied ? 'הקישור הועתק' : 'העתקת הקישור'}
            </Button>
          </div>
        </div>
      )}
      <Card className="flex flex-col gap-3">
        <Button size="lg" onClick={google} loading={busy}>
          התחברות עם Google
        </Button>
        <ErrorText>{error}</ErrorText>
        {showPassword ? (
          <form onSubmit={withPassword} className="flex flex-col gap-3 border-t border-zinc-100 pt-3">
            <Field label="אימייל">
              <input name="email" type="email" required dir="ltr" autoComplete="username" className={inputClass} />
            </Field>
            <Field label="סיסמה">
              <input name="password" type="password" required dir="ltr" autoComplete="current-password" className={inputClass} />
            </Field>
            <Button type="submit" variant="secondary" loading={busy}>
              כניסה
            </Button>
          </form>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setShowPassword(true)}>
            כניסת מרצה עם סיסמה
          </Button>
        )}
      </Card>
      {demo && (
        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold">ניסיון בלי חשבון</h2>
          <p className="text-sm text-zinc-600">חשבונות דמו משותפים עם קורס לדוגמה. אפשר לפתוח שיעור כמרצה ולסרוק את הקוד מהטלפון כסטודנט.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" loading={busy} onClick={() => signIn(DEMO.lecturer, DEMO_PASSWORD)}>
              נסו כמרצה
            </Button>
            <Button variant="secondary" loading={busy} onClick={() => signIn(DEMO.student, DEMO_PASSWORD)}>
              נסו כסטודנט
            </Button>
          </div>
        </Card>
      )}
    </Screen>
  );
}
