import { expect, type Page, test } from '@playwright/test';
import { createRequire } from 'node:module';
import { checkIn, lecturerPage, makeClass, phone, qrToken, startSession, endLesson } from './support';

const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp');

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('ping', ['נועה', 'איתי', 'מאיה']);
});
test.afterAll(async () => klass?.cleanup());

async function tap(student: Page, fx: number, fy: number) {
  const img = student.getByAltText('תמונת הכיתה', { exact: true });
  await expect(img).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  const box = (await img.boundingBox())!;
  await student.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await expect(student.getByText('התקבל ✓')).toBeVisible({ timeout: 8_000 });
}

test('4c · after-class check: the lecturer starts it after the lesson ended; a student taps their seat from home', async ({ browser }) => {
  const lp = await lecturerPage(browser, klass.lecturer);
  const sessionId = await startSession(lp);
  const sp = await phone(browser, klass.students[0], 0);
  await checkIn(sp, await qrToken(lp, sessionId));

  const photo = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#d9d2c3' } }).jpeg().toBuffer();
  await lp.getByLabel('צילום כיתה').setInputFiles({ name: 'class.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(lp.getByText(/בתמונה ·/)).toBeVisible({ timeout: 20_000 });
  await endLesson(lp);
  await expect(lp.getByText('הסתיים', { exact: true })).toBeVisible({ timeout: 10_000 });

  await lp.getByRole('button', { name: 'בדיקה אחרי השיעור · 24 שעות' }).click();
  await expect(lp.getByText(/בדיקה אחרי השיעור פתוחה עד/)).toBeVisible({ timeout: 8_000 });

  // Later, at home: the student's home page points to the check, and one tap on the lesson page answers it.
  await sp.goto('/');
  await sp.getByRole('link', { name: /בדיקת נוכחות/ }).click();
  await expect(sp.getByText('בדיקת נוכחות לשיעור הזה')).toBeVisible({ timeout: 10_000 });
  await tap(sp, 0.19, 0.55);
  await expect(lp.getByText(/1 תגובות/)).toBeVisible({ timeout: 8_000 });
});

test('4 · Visual Ping: the lecturer fixes the AI boxes; a tap outside the fixed boxes is flagged, taps inside are not', async ({ browser }) => {
  const lp = await lecturerPage(browser, klass.lecturer);
  const sessionId = await startSession(lp);
  const phones: Page[] = [];
  for (const [i, s] of klass.students.entries()) {
    const p = await phone(browser, s, i);
    await checkIn(p, await qrToken(lp, sessionId));
    phones.push(p);
  }

  // MockProvider sees three people at x ≈ 0.19 / 0.50 / 0.81, y 0.35–0.75.
  const photo = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#d9d2c3' } }).jpeg().toBuffer();
  await lp.getByLabel('צילום כיתה').setInputFiles({ name: 'class.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(lp.getByText(/בתמונה ·/)).toBeVisible({ timeout: 20_000 });

  // The lecturer removes the middle box (not a person) and adds one where the AI missed someone, at the top.
  await lp.getByText('תמונת הכיתה', { exact: true }).click();
  await lp.getByRole('button', { name: 'תיקון הזיהוי' }).click();
  const classPhoto = lp.getByTestId('class-photo');
  await expect.poll(() => classPhoto.locator('img').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  const at = async (fx: number, fy: number) => {
    const b = (await classPhoto.boundingBox())!;
    await classPhoto.click({ position: { x: b.width * fx, y: b.height * fy } });
  };
  await at(0.5, 0.55);
  await lp.getByRole('button', { name: 'הסרת הריבוע' }).click();
  await at(0.5, 0.15);
  await expect(lp.getByText(/3 מסומנים/)).toBeVisible();
  // A drag draws a box of its own size (top corner, away from everyone's taps).
  await classPhoto.scrollIntoViewIfNeeded();
  const b = (await classPhoto.boundingBox())!;
  await lp.mouse.move(b.x + b.width * 0.86, b.y + b.height * 0.05);
  await lp.mouse.down();
  await lp.mouse.move(b.x + b.width * 0.95, b.y + b.height * 0.2, { steps: 5 });
  await lp.mouse.up();
  await expect(lp.getByText(/4 מסומנים/)).toBeVisible();
  await lp.getByRole('button', { name: 'שמירה' }).click();
  await expect(lp.getByText('סומן ידנית')).toBeVisible({ timeout: 8_000 });

  await lp.getByRole('button', { name: 'בדיקה ויזואלית · 45 ש׳' }).click();
  await tap(phones[0], 0.19, 0.55);
  await tap(phones[1], 0.5, 0.55); // the removed box: now an empty spot
  await tap(phones[2], 0.5, 0.15); // the added box
  await expect(lp.getByText(/3 תגובות/)).toBeVisible({ timeout: 8_000 });

  await lp.getByText('סיום עכשיו').click();
  await expect(lp.getByText('תוצאות הבדיקה האחרונה')).toBeVisible({ timeout: 10_000 });
  const flagged = lp.locator('tbody tr').filter({ hasText: 'לבדיקה' });
  await expect(flagged).toHaveCount(1);
  await expect(flagged).toContainText(klass.students[1].name);
  // The flagged student is told to see the lecturer.
  await expect(phones[1].getByText('הנוכחות שלך סומנה לבדיקה')).toBeVisible({ timeout: 10_000 });
  await expect(phones[1].getByText('גשו למרצה בסוף השיעור כדי לאמת את הנוכחות.')).toBeVisible();
  await expect(phones[0].getByText('הנוכחות נרשמה')).toBeVisible();
});
