import { expect, test } from '@playwright/test';
import { checkIn, lecturerPage, makeClass, openTab, phone, qrToken, startSession } from './support';

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('lost', ['יעל']);
});
test.afterAll(async () => klass?.cleanup());

test('5b · "I\'m lost" with an optional note: the note lands in the feed anonymously', async ({ browser }) => {
  const lp = await lecturerPage(browser, klass.lecturer);
  const sessionId = await startSession(lp);
  const sp = await phone(browser, klass.students[0], 0);
  await checkIn(sp, await qrToken(lp, sessionId));

  await sp.getByRole('button', { name: 'הלכתי לאיבוד' }).click();
  await expect(sp.getByText('המרצה קיבל/ה את זה')).toBeVisible();
  const note = 'לא הבנתי למה Observer ולא polling';
  await sp.getByLabel('רוצים לכתוב מה לא ברור?').fill(note);
  await sp.getByRole('button', { name: 'שליחה כשאלה אנונימית' }).click();
  await expect(sp.getByText('נוסף לשאלות ✓')).toBeVisible();
  await expect(sp.getByLabel('רוצים לכתוב מה לא ברור?')).toBeHidden();

  // The lecturer sees the note in the feed, and nothing in it names the student.
  await openTab(lp, 'שאלות וסקרים');
  const post = lp.locator('li', { hasText: note });
  await expect(post).toBeVisible({ timeout: 5_000 });
  await expect(post).not.toContainText(klass.students[0].name);

  // A formula inside Hebrew keeps its direction, and the author cannot upvote their own question.
  await sp.getByPlaceholder('שאלה, הערה או הצעה למרצה…').fill('למה המקרה הגרוע הוא O(n^2)?');
  await sp.getByRole('button', { name: 'שליחה', exact: true }).click();
  const mine = sp.getByRole('listitem').filter({ hasText: 'למה המקרה הגרוע' });
  await expect(mine.locator('bdi[dir="ltr"]')).toHaveText('O(n^2)', { timeout: 10_000 });
  // The phone that asked greys out the vote on its own question (the server refuses it anyway).
  await expect(mine.getByRole('button', { name: /השאלה שלך/ })).toBeDisabled();
  await expect(mine).toContainText('השאלה שלך');
});
