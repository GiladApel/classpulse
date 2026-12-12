import { expect, test } from '@playwright/test';
import { checkIn, lecturerPage, lessonId, makeClass, openTab, phone, qrToken, endLesson, startSession } from './support';

let klass: Awaited<ReturnType<typeof makeClass>>;
test.beforeAll(async () => {
  klass = await makeClass('enr', ['יעל אורן', 'נועה בר', 'עומר גל', 'חשבון ניסיון'], { admin: true });
});
test.afterAll(async () => klass?.cleanup());

test('10 · a new lecturer sets up a course; an enrolled student finds the live lesson at home and checks in', async ({ browser }) => {
  const [yael, noa, omer] = klass.students;

  // The admin makes Omer a lecturer.
  const admin = await lecturerPage(browser, klass.lecturer);
  await admin.getByRole('link', { name: 'ניהול משתמשים' }).click();
  await admin.getByLabel('חיפוש משתמש').fill(omer.name);
  await expect(admin.getByRole('listitem')).toHaveCount(1);
  await admin.getByRole('button', { name: 'הפיכה למרצה' }).click();
  await expect(admin.getByRole('listitem').getByText('מרצה', { exact: true })).toBeVisible();

  // ...and deletes an account that was never used.
  const unused = klass.students[3];
  await admin.getByLabel('חיפוש משתמש').fill(unused.name);
  await expect(admin.getByRole('listitem')).toHaveCount(1);
  await admin.getByRole('button', { name: `עוד: ${unused.name}` }).click();
  await admin.getByRole('menuitem', { name: 'מחיקת המשתמש' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'מחיקה' }).click();
  await expect(admin.getByText('לא נמצאו משתמשים')).toBeVisible();

  // Omer creates his course, uploads the roster (Yael only) and sets a meeting for today.
  const lp = await lecturerPage(browser, omer);
  await expect(lp.getByText('עוד אין לך קורסים')).toBeVisible();
  await lp.getByRole('button', { name: 'קורס חדש' }).click();
  await lp.getByLabel('קוד קורס').fill('OOP');
  await lp.getByLabel('שם הקורס').fill('תכנות מונחה עצמים');
  await lp.getByRole('dialog').getByRole('button', { name: 'יצירה' }).click();
  await expect(lp.getByRole('tab', { name: 'ניהול' })).toHaveAttribute('aria-selected', 'true');
  await lp.getByLabel('העלאת קובץ Excel או CSV').setInputFiles({ name: 'roster.csv', mimeType: 'text/csv', buffer: Buffer.from(`ת.ז.,שם\n${yael.student_id},${yael.name}\n`) });
  await expect(lp.getByText('נוספו 1, עודכנו 0')).toBeVisible();
  await expect(lp.getByRole('row', { name: new RegExp(yael.student_id) }).getByTitle('נכנס/ה לאפליקציה')).toContainText(yael.name);

  await lp.getByRole('button', { name: '+ מפגש שבועי' }).click();
  await lp.getByLabel('יום', { exact: true }).selectOption(String(new Date().getDay()));
  await lp.getByLabel('משעה').fill('00:00');
  await lp.getByLabel('עד שעה').fill('23:59');
  await lp.getByLabel('חדר', { exact: true }).fill('305');
  await lp.getByRole('button', { name: 'שמירת מערכת השעות' }).click();
  await expect(lp.getByRole('button', { name: 'נשמר' })).toBeVisible();

  // Yael signs in once and finds the course and its timetable at home.
  const yp = await phone(browser, yael, 0);
  await expect(yp.getByRole('link', { name: /תכנות מונחה עצמים OOP/ })).toBeVisible();
  await expect(yp.getByText('חדר 305').first()).toBeVisible(); // the phone layout comes first

  // The lecturer starts the lesson from the "now" card on his home screen: the first lesson's name is suggested, he renames it.
  await lp.goto('/');
  await lp.getByRole('button', { name: 'התחלת השיעור עכשיו' }).click();
  const name = lp.getByRole('dialog').getByLabel('שם השיעור');
  await expect(name).toHaveValue('הרצאה 1');
  await name.fill('שיעור פתיחה');
  await lp.getByRole('dialog').getByRole('button', { name: 'אישור' }).click();
  await expect(lp.getByRole('heading', { name: 'שיעור פתיחה' })).toBeVisible();
  await lp.waitForURL(/\/lesson\/\w+/);
  const sessionId = lessonId(lp);

  // Yael's home shows the live lesson; it opens on the forum, where she can ask and vote even before checking in.
  await expect(yp.getByText('שיעור פעיל עכשיו')).toBeVisible({ timeout: 10_000 });
  await yp.getByRole('link', { name: /כניסה לשיעור/ }).click();
  await expect(yp.getByText('אפשר לשאול ולהצביע גם מהבית', { exact: false })).toBeVisible();
  await expect(yp.getByRole('button', { name: 'הלכתי לאיבוד' })).toBeVisible();
  await yp.getByPlaceholder('שאלה, הערה או הצעה למרצה…').fill('שאלה מהבית');
  await yp.getByRole('button', { name: 'שליחה', exact: true }).click();
  await expect(yp.getByText('שאלה מהבית', { exact: true })).toBeVisible({ timeout: 10_000 });
  await checkIn(yp, await qrToken(lp, sessionId));
  await expect(yp.getByRole('button', { name: 'הלכתי לאיבוד' })).toBeVisible();

  // Noa is in the room but not on the roster: she checks in, and the lecturer adds her with one tap.
  const np = await phone(browser, noa, 1);
  await checkIn(np, await qrToken(lp, sessionId));
  await expect(lp.getByRole('heading', { name: 'רשימת נוכחות (2)' })).toBeVisible({ timeout: 15_000 });
  await lp.getByRole('button', { name: 'לא ברשימה · הוספה' }).click();
  await expect(lp.getByRole('button', { name: 'לא ברשימה · הוספה' })).toHaveCount(0);

  // After the lesson the lecturer adds a review question; Yael reads it in the materials tab.
  await endLesson(lp);
  await openTab(lp, 'חומרים');
  await lp.getByLabel('שאלה לתרגול').fill('מה ההבדל בין מחלקה לאובייקט?');
  await lp.getByRole('button', { name: 'פרסום שאלה' }).click();
  await expect(lp.getByText('1. מה ההבדל בין מחלקה לאובייקט?')).toBeVisible();
  await openTab(yp, 'חומרים');
  await expect(yp.getByText('מה ההבדל בין מחלקה לאובייקט?')).toBeVisible();

  // From his home screen Omer opens the course's management, renames it and then deletes it.
  await lp.goto('/dash');
  await lp.getByRole('button', { name: 'עוד עבור OOP' }).click();
  await lp.getByRole('menuitem', { name: 'ניהול הקורס' }).click();
  await expect(lp.getByRole('tab', { name: 'ניהול' })).toHaveAttribute('aria-selected', 'true');
  await expect(lp.getByRole('button', { name: 'שמירה' })).toBeDisabled();
  await lp.getByLabel('שם הקורס').fill('תכנות מונחה עצמים ב');
  await lp.getByRole('button', { name: 'שמירה' }).click();
  await expect(lp.getByRole('heading', { name: 'תכנות מונחה עצמים ב' })).toBeVisible();

  await lp.getByRole('button', { name: 'מחיקת הקורס' }).click();
  const dialog = lp.getByRole('dialog');
  await expect(dialog.getByText('יימחקו גם שיעור אחד עם הנוכחות והשאלות, 2 סטודנטים ברשימה', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'מחיקה לצמיתות' })).toBeDisabled();
  await dialog.getByLabel(/כדי לאשר/).fill('OOP');
  await dialog.getByRole('button', { name: 'מחיקה לצמיתות' }).click();
  await lp.waitForURL(/\/dash$/);
  await expect(lp.getByText('עוד אין לך קורסים')).toBeVisible();
  await yp.goto('/');
  await expect(yp.getByRole('link', { name: /OOP/ })).toHaveCount(0);
});

test('10b · roster by email: a mistyped email keeps the student out until the lecturer fixes it', async ({ browser }) => {
  const mail = await makeClass('mail', ['רוני לב'], { noIds: true });
  try {
    const [roni] = mail.students;
    const lp = await lecturerPage(browser, mail.lecturer);
    await lp.goto(`/course/${mail.courseId}?tab=manage`);
    await lp.getByLabel('רשימה להדבקה').fill(`typo-${roni.email} רוני לב`);
    await lp.getByRole('button', { name: 'הוספת הרשימה' }).click();
    await expect(lp.getByText('נוספו 1, עודכנו 0')).toBeVisible();
    await expect(lp.getByText('1 ברשימה עוד לא נכנסו לאפליקציה')).toBeVisible();

    // Roni signs in with her real email: no ID to type, but no course either, and the page shows which email she used.
    const rp = await phone(browser, roni, 0);
    await expect(rp.getByText('עוד לא נרשמת לקורס')).toBeVisible({ timeout: 10_000 });
    await expect(rp.getByText(roni.email)).toBeVisible();

    // The lecturer fixes the email; Roni is linked at once and finds the course.
    await lp.getByRole('button', { name: 'תיקון המייל של רוני לב' }).click();
    await lp.getByLabel('מייל מתוקן').fill(roni.email);
    await lp.getByRole('cell').getByRole('button', { name: 'שמירה' }).click();
    await expect(lp.getByRole('row', { name: /רוני לב/ }).getByTitle('נכנס/ה לאפליקציה')).toContainText('רוני לב', { timeout: 10_000 });
    await expect(lp.getByText('ברשימה עוד לא נכנסו לאפליקציה')).toHaveCount(0);
    await rp.reload();
    await expect(rp.getByRole('link', { name: new RegExp(`E2E mail E2E`) })).toBeVisible({ timeout: 10_000 });

    // Her phone dies in class: the lecturer adds her by name from the roster (her key is generated, nobody knows it).
    await lp.goto('/dash');
    await startSession(lp);
    await lp.getByRole('button', { name: 'הוספה ידנית' }).click();
    await lp.getByRole('dialog').getByLabel('סטודנט').selectOption({ label: 'רוני לב' });
    await lp.getByRole('dialog').getByRole('button', { name: 'הוספה' }).click();
    await expect(lp.getByRole('row', { name: /רוני לב/ })).toContainText('הוספה ידנית');
    await endLesson(lp);
  } finally {
    await mail.cleanup();
  }
});
