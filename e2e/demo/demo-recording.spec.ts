import { expect, type Page, test } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { checkIn, endLesson, lecturerPage, makeClass, openTab, phone, qrToken } from '../support';

// The demo video (docs/10-demo-plan.md §4): one lesson played by a lecturer window and two phones on the mock AI, with a
// narrated line per action. Run with `npm run demo:video`: voice.mjs speaks narration.json first, this spec records one
// .webm per window into demo-video/ (not committed), and compose.mjs joins them with the voice and the subtitles.
const sharp = createRequire(new URL('../../apps/api/package.json', import.meta.url))('sharp');
const dir = process.env.DEMO_VIDEO!;
const voice: { steps: Record<string, { lines: { sec: number }[] }> } = JSON.parse(readFileSync(join(dir, 'voice.json'), 'utf8'));
const GAP_MS = 350;
/** Time to look at a result before the next line. */
const hold = (page: Page, ms = 2500) => page.waitForTimeout(ms);

// compose.mjs lines the windows, the voice and the subtitles up from these times (ms since the lecturer window opened).
const t0 = Date.now();
const windows: { label: string; page: Page; at: number }[] = [];
const cues: { at: number; step: string; line: number }[] = [];
let speakingUntil = 0;

/** Starts a narrated line once the previous one has finished, so the action that follows happens while it is heard. */
async function say(page: Page, step: string, line: number) {
  const wait = speakingUntil - (Date.now() - t0);
  if (wait > 0) await page.waitForTimeout(wait);
  const at = Date.now() - t0;
  cues.push({ at, step, line });
  speakingUntil = at + voice.steps[step].lines[line].sec * 1000 + GAP_MS;
}
async function opened(label: string, open: Promise<Page>) {
  const at = Date.now() - t0;
  const page = await open;
  windows.push({ label, page, at });
  return page;
}

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('demo', ['דנה כהן', 'אבי לוי']);
});
test.afterAll(async () => {
  const list = await Promise.all(windows.map(async (w) => ({ label: w.label, at: w.at, video: await w.page.video()!.path() })));
  writeFileSync(join(dir, 'timeline.json'), JSON.stringify({ windows: list, cues, end: Date.now() - t0 }, null, 2));
  await klass?.cleanup();
});

/** A drawn classroom: three students where the mock AI puts its boxes (x 0.10–0.28, 0.41–0.59, 0.72–0.90; y 0.35–0.75). */
function classPhoto(): Promise<Buffer> {
  const person = (cx: number, color: string) => `
    <circle cx="${cx}" cy="335" r="52" fill="#e2b48f"/>
    <path d="M${cx - 30} 305 q30 -45 60 0 q-5 -35 -30 -38 q-25 3 -30 38z" fill="#3f2d23"/>
    <rect x="${cx - 95}" y="395" width="190" height="210" rx="70" fill="${color}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
    <rect width="1200" height="800" fill="#ece6da"/>
    <rect x="360" y="40" width="480" height="150" rx="8" fill="#f8fafc" stroke="#94a3b8" stroke-width="6"/>
    ${person(228, '#2563eb')}${person(600, '#16a34a')}${person(972, '#b45309')}
    <rect x="0" y="560" width="1200" height="70" fill="#a16207"/>
    <rect x="0" y="630" width="1200" height="170" fill="#78716c"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();
}

async function tapSeat(student: Page, fx: number, fy: number) {
  const img = student.getByAltText('תמונת הכיתה', { exact: true });
  await expect(img).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  const box = (await img.boundingBox())!;
  await student.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await expect(student.getByText('התקבל ✓')).toBeVisible({ timeout: 8_000 });
}

test('demo: attendance, the class check, I am lost, a poll from a slide, after the lecture', async ({ browser }) => {
  test.setTimeout(8 * 60_000);

  // 1. Attendance: the lecturer starts the lesson; the projector shows the rotating QR; two phones scan it.
  const lp = await opened('Lecturer', lecturerPage(browser, klass.lecturer));
  await lp.goto('/dash');
  // The phones are signed in from the start, so the video never waits for a sign-in.
  const dana = await opened('Dana · iPhone', phone(browser, klass.students[0], 0));
  const avi = await opened('Avi · Pixel', phone(browser, klass.students[1], 1));
  await expect(lp.getByRole('button', { name: 'התחלת שיעור', exact: true })).toBeVisible();
  await say(lp, 'checkin', 0);
  await lp.getByRole('button', { name: 'התחלת שיעור', exact: true }).click();
  await expect(lp.getByRole('dialog').getByLabel('שם השיעור')).toHaveValue('הרצאה 1');
  await lp.waitForTimeout(1500);
  await lp.getByRole('dialog').getByRole('button', { name: 'אישור' }).click();
  await lp.waitForURL(/\/lesson\/\w+/);
  const sessionId = new URL(lp.url()).pathname.split('/').pop()!;
  await say(lp, 'checkin', 1);
  await lp.goto(`/projector/${sessionId}`);
  await say(lp, 'checkin', 2);
  await say(lp, 'checkin', 3);
  await lp.goto(`/lesson/${sessionId}`);
  await checkIn(dana, await qrToken(lp, sessionId));
  await checkIn(avi, await qrToken(lp, sessionId));
  await expect(lp.getByRole('heading', { name: 'רשימת נוכחות (2)' })).toBeVisible({ timeout: 15_000 });
  await hold(lp, 3000);

  // 2. The class check: one photo, the count and its boxes, then a Visual Ping; Avi taps an empty spot and is flagged.
  await say(lp, 'antifraud', 0);
  await say(lp, 'antifraud', 1);
  await lp.getByLabel('צילום כיתה').setInputFiles({ name: 'class.jpg', mimeType: 'image/jpeg', buffer: await classPhoto() });
  await say(lp, 'antifraud', 2);
  await expect(lp.getByText(/בתמונה ·/)).toBeVisible({ timeout: 20_000 });
  await lp.getByText('תמונת הכיתה', { exact: true }).click();
  await lp.getByTestId('class-photo').scrollIntoViewIfNeeded();
  await say(lp, 'antifraud', 3);
  await lp.getByRole('button', { name: 'בדיקה ויזואלית · 45 ש׳' }).click();
  await tapSeat(dana, 0.19, 0.55);
  await say(lp, 'antifraud', 4);
  await tapSeat(avi, 0.5, 0.15);
  await lp.getByText('סיום עכשיו').click();
  await expect(lp.locator('tbody tr').filter({ hasText: 'לבדיקה' })).toHaveCount(1, { timeout: 10_000 });
  await lp.locator('tbody tr').filter({ hasText: 'לבדיקה' }).scrollIntoViewIfNeeded();
  await hold(lp, 3500);

  // 3. I'm lost: the meter counts, the note lands as an anonymous question.
  await say(dana, 'lost', 0);
  await dana.getByRole('button', { name: 'הלכתי לאיבוד' }).click();
  await say(lp, 'lost', 1);
  await openTab(lp, 'שאלות וסקרים');
  await say(dana, 'lost', 2);
  await dana.getByLabel('רוצים לכתוב מה לא ברור?').fill('לא הבנתי את ההבדל בין Strategy ל-State');
  await dana.getByRole('button', { name: 'שליחה כשאלה אנונימית' }).click();
  await expect(lp.getByText('לא הבנתי את ההבדל בין Strategy ל-State')).toBeVisible({ timeout: 10_000 });
  await hold(lp, 3000);

  // 4. A poll from a slide: the AI drafts it, the lecturer opens one, the phones vote, then the reveal.
  await say(lp, 'poll', 0);
  await lp.getByLabel('העלאת תמונה').setInputFiles({ name: 'slide.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71]) });
  await lp.getByRole('button', { name: /איזה תבנית עיצוב/ }).click();
  await say(lp, 'poll', 1);
  await lp.getByRole('button', { name: 'פתיחת הסקר' }).click();
  for (const p of [dana, avi]) await expect(p.getByText('איזה תבנית עיצוב מפרידה בין יצירת אובייקט לשימוש בו?')).toBeVisible({ timeout: 10_000 });
  await say(lp, 'poll', 2);
  await dana.getByRole('button', { name: 'Factory' }).click();
  await avi.getByRole('button', { name: 'Observer' }).click();
  await lp.waitForTimeout(1500);
  await lp.getByRole('button', { name: 'סגירה וחשיפת התשובה' }).click();
  await hold(lp, 3500);

  // 5. After the lecture: the phones ask for a comment; a transcript becomes a summary; one click publishes it.
  await say(lp, 'end', 0);
  await endLesson(lp);
  await expect(dana.getByText('איך היה השיעור?')).toBeVisible({ timeout: 10_000 });
  await hold(lp, 2000);
  await say(lp, 'end', 1);
  await openTab(lp, 'חומרים');
  const transcript = 'WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nהיום נדבר על Strategy ועל State.\n';
  await lp.getByLabel('העלאת הקלטה או תמליל').setInputFiles({ name: 'lecture.vtt', mimeType: 'text/vtt', buffer: Buffer.from(transcript) });
  await expect(lp.getByRole('button', { name: 'פרסום לסטודנטים' })).toBeVisible({ timeout: 30_000 });
  await say(lp, 'end', 2);
  await lp.getByRole('button', { name: 'פרסום לסטודנטים' }).click();
  await expect(lp.getByText('פורסם לסטודנטים')).toBeVisible({ timeout: 10_000 });
  await openTab(dana, 'חומרים');
  await expect(dana.getByRole('heading', { name: 'סיכום ההרצאה' })).toBeVisible({ timeout: 10_000 });
  await say(lp, 'end', 3);
  await lp.getByRole('heading', { name: 'דוח למרצה' }).scrollIntoViewIfNeeded();

  // 6. Homework: the lecturer publishes a PDF, the AI builds a hidden rubric; Dana gets feedback on her solution.
  const pdf = (name: string, text: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n% ${text}\n`) });
  await say(lp, 'homework', 0);
  await openTab(lp, 'שיעורי בית');
  await lp.getByRole('button', { name: 'שיעורי בית חדשים' }).click();
  const publish = lp.getByRole('dialog');
  await publish.getByLabel('כותרת').fill('תרגיל 2 — Strategy');
  await publish.getByLabel('קובץ המטלה').setInputFiles(pdf('hw2.pdf', 'Homework 2'));
  await publish.getByRole('button', { name: 'פרסום' }).click();
  await lp.getByRole('link', { name: /תרגיל 2 — Strategy/ }).click();
  await say(lp, 'homework', 1);
  await expect(lp.getByText('ממשק Strategy · שתי מימושים · Context')).toBeVisible({ timeout: 15_000 });
  await say(dana, 'homework', 2);
  await dana.goto('/');
  await dana.getByRole('link', { name: /תרגיל 2 — Strategy/ }).click();
  await expect(dana.getByText('נותרו 2 מתוך 2 בדיקות', { exact: false })).toBeVisible({ timeout: 10_000 });
  await dana.getByLabel('קבלת משוב').setInputFiles(pdf('solution.pdf', 'my solution'));
  await expect(dana.getByText('סעיפים שלא נענו:')).toBeVisible({ timeout: 15_000 });
  await say(dana, 'homework', 3);
  await dana.getByText('ציירו דיאגרמת מחלקות').scrollIntoViewIfNeeded();
  await hold(dana, 2500);
  await lp.waitForTimeout(Math.max(0, speakingUntil - (Date.now() - t0)) + 1500);
});
