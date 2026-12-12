import { expect, test } from '@playwright/test';
import { checkIn, lecturerPage, makeClass, openTab, phone, qrToken, startSession, endLesson } from './support';

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('lect', ['שירן', 'עידו']);
});
test.afterAll(async () => klass?.cleanup());

test('lecture page: after the lecture ends, a student who missed it sees the answer, materials and practice, and asks in the course forum', async ({ browser }) => {
  const [shiran, ido] = klass.students;
  const lp = await lecturerPage(browser, klass.lecturer);

  // Ido attends an earlier lecture only, so he is in the course but misses the next one.
  const earlier = await startSession(lp);
  await checkIn(await phone(browser, ido, 1), await qrToken(lp, earlier));
  await endLesson(lp);
  await lp.goto('/dash');
  const sessionId = await startSession(lp);
  const sp = await phone(browser, shiran, 0);
  await checkIn(sp, await qrToken(lp, sessionId));
  await sp.getByPlaceholder('שאלה, הערה או הצעה למרצה…').fill('מה ההבדל בין Strategy ל-State?');
  await sp.getByRole('button', { name: 'שליחה', exact: true }).click();

  // Live poll from a slide (camera or gallery): the AI drafts 3 and the lecturer opens one.
  await openTab(lp, 'שאלות וסקרים');
  await lp.getByLabel('העלאת תמונה').setInputFiles({ name: 'slide.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71]) });
  await lp.getByRole('button', { name: /איזה תבנית עיצוב/ }).click();
  // It closes by itself after the chosen time (2 minutes by default); everyone sees the countdown.
  await expect(lp.getByLabel('סגירה אוטומטית')).toHaveValue('120');
  await lp.getByRole('button', { name: 'פתיחת הסקר' }).click();
  await expect(lp.getByText('פתוח · 0 הצבעות')).toBeVisible();
  await expect(sp.getByText('איזה תבנית עיצוב מפרידה בין יצירת אובייקט לשימוש בו?')).toBeVisible();
  await expect(sp.getByLabel(/נותרו \d+ שניות/)).toContainText(/[12]:\d\d/);

  // Or written by hand, no slide: a third answer added, no correct answer marked (an opinion poll). It replaces the open one.
  await lp.getByRole('button', { name: /כתיבת שאלה ידנית/ }).click();
  await lp.getByLabel('שאלה', { exact: true }).fill('מה הכי קשה עד עכשיו?');
  await lp.getByLabel('תשובה 1', { exact: true }).fill('Strategy');
  await lp.getByLabel('תשובה 2', { exact: true }).fill('Observer');
  await lp.getByRole('button', { name: 'הוספת תשובה' }).click();
  await lp.getByLabel('תשובה 3', { exact: true }).fill('State');
  await lp.getByRole('button', { name: 'פתיחת הסקר' }).click();
  await expect(sp.getByText('מה הכי קשה עד עכשיו?')).toBeVisible();
  await expect(sp.getByRole('button', { name: 'State' })).toBeVisible();

  await endLesson(lp);
  await expect(lp.getByText('הסתיים', { exact: true })).toBeVisible();

  // After the end: a written answer, a practice question and a link.
  await lp.getByRole('button', { name: 'כתיבת תשובה' }).click();
  await lp.getByLabel('תשובה', { exact: true }).fill('Strategy בוחר אלגוריתם; State משנה התנהגות לפי מצב.');
  await lp.getByRole('button', { name: 'שמירת תשובה' }).click();
  await openTab(lp, 'חומרים');
  await lp.getByLabel('שאלה לתרגול').fill('מתי נעדיף Strategy על פני if/else?');
  await lp.getByRole('button', { name: 'פרסום שאלה' }).click();
  await expect(lp.getByText('1. מתי נעדיף Strategy על פני if/else?')).toBeVisible();
  // Open questions drafted from the slide deck: 8 come back checked; drop one and publish the rest.
  await lp.getByLabel(/העלאת ההרצאה/).setInputFiles({ name: 'lecture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(lp.getByRole('checkbox')).toHaveCount(8);
  await lp.getByRole('checkbox').first().uncheck();
  await lp.getByRole('button', { name: 'פרסום המסומנות (7)' }).click();
  await expect(lp.getByRole('checkbox')).toHaveCount(0);
  // One button opens the file picker and uploads right away, titled by the file name.
  await lp.getByLabel('העלאת קובץ או תמונה').setInputFiles({ name: 'slides.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(lp.getByText('slides.pdf', { exact: true })).toBeVisible();
  // The file name is only a starting title; the lecturer renames it from the row's menu.
  await lp.getByRole('button', { name: 'עוד: slides.pdf' }).click();
  await lp.getByRole('menuitem', { name: 'שינוי כותרת' }).click();
  await lp.getByRole('dialog').getByLabel('כותרת').fill('שקפים: Strategy');
  await lp.getByRole('dialog').getByRole('button', { name: 'שמירה' }).click();
  await expect(lp.getByText('שקפים: Strategy', { exact: true })).toBeVisible();
  await lp.getByLabel('קישור', { exact: true }).fill('https://refactoring.guru/design-patterns/strategy');
  await lp.getByRole('button', { name: 'הוספת קישור' }).click();

  // Ido finds the lecture from his course page.
  const ip = await phone(browser, ido, 1);
  await ip.goto(`/course/${klass.courseId}`);
  // The earlier lesson is still running, so it is listed first; Ido opens the one he missed.
  await ip.getByRole('link', { name: /הרצאה 2/ }).click();
  await expect(ip).toHaveURL(new RegExp(`/lesson/${sessionId}`));
  // A past lesson opens on its materials.
  await expect(ip.getByRole('link', { name: /refactoring\.guru/ })).toBeVisible();
  await expect(ip.getByRole('listitem').filter({ hasText: 'מתי נעדיף Strategy על פני if/else?' })).toBeVisible();
  await expect(ip.getByText('במה שונה State מ-Strategy, למרות שהמבנה שלהן כמעט זהה?')).toBeVisible();
  await expect(ip.getByText('הסבירו מה תפקידו של ה-Subject בתבנית Observer')).toHaveCount(0); // unticked
  await expect(ip.getByRole('button', { name: /שקפים: Strategy/ })).toBeVisible();

  await openTab(ip, 'שיעור');
  await expect(ip.getByText('Strategy בוחר אלגוריתם; State משנה התנהגות לפי מצב.')).toBeVisible();
  // The lesson is over, so its forum is read-only; he asks in the course forum, and the lecturer answers there.
  await expect(ip.getByPlaceholder('שאלה, הערה או הצעה למרצה…')).toHaveCount(0);
  await ip.getByRole('link', { name: 'לפורום הקורס' }).click();
  await ip.getByPlaceholder('שאלה לקורס…').fill('שאלה אחרי השיעור');
  await ip.getByRole('button', { name: 'שליחה', exact: true }).click();
  await expect(ip.getByText('שאלה אחרי השיעור', { exact: true })).toBeVisible();

  await lp.goto(`/course/${klass.courseId}?tab=forum`);
  await expect(lp.getByText('שאלה אחרי השיעור', { exact: true })).toBeVisible();
  await lp.getByRole('button', { name: 'כתיבת תשובה' }).click();
  await lp.getByLabel('תשובה', { exact: true }).fill('נעבור על זה בשיעור הבא');
  await lp.getByRole('button', { name: 'שמירת תשובה' }).click();
  await expect(ip.getByText('נעבור על זה בשיעור הבא')).toBeVisible({ timeout: 10_000 });
});
