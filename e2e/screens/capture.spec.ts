import { expect, type Page, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { apiAs, checkIn, CLASSROOM, lecturerPage, makeClass, openTab, phone, qrToken } from '../support';

// Screenshots of the main screens, before and after a UI change (docs/assets/screens/<SCREENS_SET>/).
// The class is set up through the API, not the UI, so the same script runs against any version of the screens.
// axe.json counts the accessibility violations (WCAG 2.x A/AA) found on each screen.
const dir = join(process.env.SCREENS_DIR!, process.env.SCREENS_SET ?? 'current');
mkdirSync(dir, { recursive: true });
const axe: Record<string, Record<string, number>> = {};
const shot = async (page: Page, name: string) => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(dir, `${name}.png`) });
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  axe[name] = Object.fromEntries(violations.map((v) => [`${v.impact}: ${v.id}`, v.nodes.length]));
};

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('screens', ['דנה כהן', 'אבי לוי', 'נועה מזרחי']);
});
test.afterAll(async () => {
  writeFileSync(join(dir, 'axe.json'), JSON.stringify(axe, null, 2));
  await klass?.cleanup();
});

test('capture the main screens', async ({ browser }) => {
  test.setTimeout(8 * 60_000);
  const lp = await lecturerPage(browser, klass.lecturer);
  await lp.goto('/dash');
  await shot(lp, '01-lecturer-home');

  const started = await apiAs(lp, 'POST', '/sessions', {
    courseId: klass.courseId,
    title: 'הרצאה 3 · תבניות עיצוב',
    location: { lat: CLASSROOM.latitude, lng: CLASSROOM.longitude, accuracyM: 15 },
    geofenceMode: 'lenient',
    geofenceRadiusM: 150,
  });
  const sessionId: string = started.body.id;

  const phones = [];
  for (const [i, s] of klass.students.entries()) {
    const p = await phone(browser, s, i);
    await checkIn(p, await qrToken(lp, sessionId));
    phones.push(p);
  }
  const [dana, avi] = phones;

  await dana.goto('/');
  await shot(dana, '02-student-home');

  await apiAs(dana, 'POST', `/sessions/${sessionId}/posts`, { text: 'אפשר עוד דוגמה ל-Observer?', anonymous: true });
  const post = await apiAs(avi, 'POST', `/sessions/${sessionId}/posts`, { text: 'מה ההבדל בין Strategy ל-State?', anonymous: false });
  await apiAs(dana, 'POST', `/posts/${post.body.id}/votes`);
  await apiAs(avi, 'POST', `/sessions/${sessionId}/lost`);

  await dana.goto(`/lesson/${sessionId}`);
  await shot(dana, '03-student-live');
  await openTab(dana, 'נוכחות');
  await shot(dana, '04-student-checked-in');

  await lp.goto(`/lesson/${sessionId}`);
  await expect(lp.getByText('אבי לוי').first()).toBeVisible({ timeout: 15_000 });
  await shot(lp, '05-lecturer-attendance');
  await openTab(lp, 'שאלות וסקרים');
  await shot(lp, '06-lecturer-questions');

  await lp.goto(`/projector/${sessionId}`);
  await shot(lp, '07-projector-qr');

  const poll = await apiAs(lp, 'POST', `/sessions/${sessionId}/polls`, {
    question: 'איזו תבנית מפרידה בין יצירת אובייקט לשימוש בו?',
    options: ['Factory', 'Observer', 'Adapter', 'Singleton'],
    correctIndex: 0,
    open: true,
    durationSec: 120,
  });
  await apiAs(dana, 'POST', `/polls/${poll.body.id}/votes`, { optionIndex: 0 });
  await apiAs(phones[2], 'POST', `/polls/${poll.body.id}/votes`, { optionIndex: 0 });
  await avi.goto(`/lesson/${sessionId}`);
  await shot(avi, '08-student-poll');
  await shot(lp, '09-projector-poll');

  await lp.goto(`/course/${klass.courseId}`);
  await shot(lp, '10-course-hub');
});
