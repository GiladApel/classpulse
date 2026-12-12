import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { checkIn, endLesson, lecturerPage, makeClass, phone, qrToken, startSession } from './support';

const XLSX = createRequire(new URL('../apps/api/package.json', import.meta.url))('xlsx');

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('att', ['דנה כהן', 'אבי לוי', 'רוני מזרחי', 'טל אברהם']);
});
test.afterAll(async () => klass?.cleanup());

test('1 · happy check-in appears on the dashboard within 1 s, then 6 · export', async ({ browser }) => {
  const lp = await lecturerPage(browser, klass.lecturer);
  const sessionId = await startSession(lp);
  await expect(lp.getByText('עדיין אין נרשמים')).toBeVisible();

  const [dana] = klass.students;
  const sp = await phone(browser, dana, 0);
  await checkIn(sp, await qrToken(lp, sessionId));
  await expect(lp.getByRole('cell', { name: dana.name, exact: true })).toBeVisible({ timeout: 1_000 });

  // 6 · the Excel export lists every present student.
  const download = lp.waitForEvent('download');
  await lp.getByRole('button', { name: 'ייצוא' }).click();
  await lp.getByRole('menuitem', { name: 'Excel' }).click();
  const file = await (await download).path();
  const sheet = XLSX.readFile(file);
  const rows = XLSX.utils.sheet_to_json(sheet.Sheets[sheet.SheetNames[0]], { header: 1 }) as unknown[][];
  expect(rows.flat()).toContain(dana.name);
  // The home page offers "התחלת שיעור" only for a course with no live lesson.
  await endLesson(lp);
});

test('2 · an expired token is rejected with a clear message', async ({ browser }) => {
  const lp = await lecturerPage(browser, klass.lecturer);
  const sessionId = await startSession(lp);
  const token = await qrToken(lp, sessionId);
  await lp.waitForTimeout(11_000); // QR_WINDOW_SEC=5 → accepted for at most 10 s

  const sp = await phone(browser, klass.students[1], 1);
  await sp.goto(`/c/${token}`);
  await expect(sp.getByText('הנוכחות לא נרשמה')).toBeVisible({ timeout: 15_000 });
  await expect(sp.getByText('הקוד פג תוקף')).toBeVisible();

  await sp.goto('/c/not-a-real-token');
  await expect(sp.getByText('קוד לא תקין')).toBeVisible({ timeout: 15_000 });
});

