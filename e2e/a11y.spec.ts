import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { apiAs, checkIn, CLASSROOM, lecturerPage, makeClass, openTab, phone, qrToken } from './support';

// NFR-09: the main screens have no serious or critical WCAG 2.2 A/AA violation (axe-core), for students and the lecturer.
let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('a11y', ['דנה כהן', 'אבי לוי']);
});
test.afterAll(async () => klass?.cleanup());

async function expectAccessible(page: Page, screen: string) {
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target}`);
  expect(blocking, `${screen}: serious or critical accessibility violations`).toEqual([]);
}

test('accessibility: login, home, live lesson, attendance, questions, projector and course screens', async ({ browser }) => {
  const lp = await lecturerPage(browser, klass.lecturer);
  await lp.goto('/dash');
  await expectAccessible(lp, 'lecturer home');

  const started = await apiAs(lp, 'POST', '/sessions', {
    courseId: klass.courseId,
    title: 'הרצאה נגישה',
    location: { lat: CLASSROOM.latitude, lng: CLASSROOM.longitude, accuracyM: 15 },
    geofenceMode: 'lenient',
    geofenceRadiusM: 150,
  });
  const sessionId: string = started.body.id;

  const sp = await phone(browser, klass.students[0], 0);
  await checkIn(sp, await qrToken(lp, sessionId));
  await apiAs(sp, 'POST', `/sessions/${sessionId}/posts`, { text: 'שאלה לבדיקת נגישות', anonymous: true });
  await expectAccessible(sp, 'student live lesson');
  await sp.goto('/');
  await expectAccessible(sp, 'student home');

  await lp.goto(`/lesson/${sessionId}`);
  await expect(lp.getByRole('cell', { name: klass.students[0].name, exact: true })).toBeVisible({ timeout: 15_000 });
  await expectAccessible(lp, 'lecturer attendance');
  await openTab(lp, 'שאלות וסקרים');
  await expectAccessible(lp, 'lecturer questions and polls');

  await lp.goto(`/course/${klass.courseId}`);
  await expectAccessible(lp, 'course page');
  await lp.goto(`/projector/${sessionId}`);
  await expectAccessible(lp, 'projector');

  const anon = await (await browser.newContext()).newPage();
  await anon.goto('/login');
  await expectAccessible(anon, 'login');
  await anon.context().close();
});
