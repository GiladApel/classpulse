import { type Browser, type BrowserContext, devices, expect, type Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import PocketBase from 'pocketbase';

const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => l.split(/=(.*)/s).slice(0, 2).map((s) => s.trim())),
);

export const PB_URL = 'http://127.0.0.1:8090';
/** The API under test treats this lecturer as the admin (ADMIN_EMAILS in playwright.config.ts). */
export const ADMIN_EMAIL = 'e2e-admin@classpulse.test';
export const CLASSROOM = { latitude: 32.1048, longitude: 35.2073, accuracy: 15 };
export const metersNorth = (m: number) => ({ ...CLASSROOM, latitude: CLASSROOM.latitude + m / 111_320 });
const PASSWORD = 'e2e-pass-1234';
const PHONES = [devices['iPhone 13'], devices['Pixel 7']];
/** `DEMO_VIDEO=<dir>` records every window (the backup demo video, docs/10-demo-plan.md). */
const video = (size: { width: number; height: number }) => (process.env.DEMO_VIDEO ? { recordVideo: { dir: process.env.DEMO_VIDEO, size } } : {});

// Every phone and lecturer window keeps live connections open; close them after each test so tests don't starve each other.
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(opened.splice(0).map((c) => c.close()));
});

export interface Person {
  id: string;
  email: string;
  name: string;
  student_id: string;
}

/** Throwaway lecturer, course and students for one spec file; `cleanup()` deletes them (records cascade with the course). */
/** `noIds`: students who never typed an ID, so the app knows them only by the email they sign in with. */
export async function makeClass(tag: string, studentNames: string[], opts: { admin?: boolean; noIds?: boolean } = {}) {
  const pb = new PocketBase(PB_URL);
  pb.autoCancellation(false);
  await pb.collection('_superusers').authWithPassword(env.PB_SUPERUSER_EMAIL, env.PB_SUPERUSER_PASSWORD);
  const run = `${tag}-${Date.now().toString(36)}`;
  const create = (email: string, data: Record<string, unknown>) =>
    pb.collection('users').create<Person>({ email, password: PASSWORD, passwordConfirm: PASSWORD, verified: true, ...data });

  if (opts.admin) {
    const stale = await pb.collection('users').getFirstListItem(pb.filter('email = {:e}', { e: ADMIN_EMAIL })).catch(() => null);
    if (stale) await pb.collection('users').delete(stale.id);
  }
  const lecturer = await create(opts.admin ? ADMIN_EMAIL : `lect-${run}@classpulse.test`, { name: `מרצה ${tag}`, role: 'lecturer' });
  const course = await pb.collection('courses').create({ code: 'E2E', name: `E2E ${tag}`, lecturer: lecturer.id });
  const students: Person[] = [];
  for (const [i, name] of studentNames.entries()) {
    const sid = `6${String(Date.now()).slice(-6)}${String(i).padStart(2, '0')}`;
    students.push(await create(`s${i}-${run}@classpulse.test`, { name, role: 'student', student_id: opts.noIds ? '' : sid }));
  }

  return {
    lecturer,
    students,
    courseId: course.id,
    async cleanup() {
      // Includes courses a promoted student created during the test.
      const people = [lecturer, ...students];
      const courses = await pb.collection('courses').getFullList({ filter: people.map((u) => `lecturer = "${u.id}"`).join(' || ') });
      for (const c of courses) await pb.collection('courses').delete(c.id).catch(() => {});
      for (const u of [lecturer, ...students]) await pb.collection('users').delete(u.id).catch(() => {});
    },
  };
}

export async function login(context: BrowserContext, email: string): Promise<Page> {
  opened.push(context);
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByText('כניסת מרצה עם סיסמה').click();
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  return page;
}

export async function lecturerPage(browser: Browser, who: Person): Promise<Page> {
  const viewport = { width: 1280, height: 900 };
  const context = await browser.newContext({
    ...video(viewport),
    viewport,
    geolocation: CLASSROOM,
    // WebKit has no clipboard permissions; Chromium needs them for the "copy link" buttons.
    permissions: browser.browserType().name() === 'chromium' ? ['geolocation', 'clipboard-read', 'clipboard-write'] : ['geolocation'],
  });
  return login(context, who.email);
}

export async function phone(browser: Browser, who: Person, i: number, geolocation = metersNorth(20)): Promise<Page> {
  const device = PHONES[i % PHONES.length];
  const context = await browser.newContext({ ...video(device.viewport), ...device, geolocation, permissions: ['geolocation'] });
  return login(context, who.email);
}

/** Starts a session with settings from the lecturer home (the course row's menu) and returns its id. */
export async function startSession(page: Page, mode: 'lenient' | 'strict' = 'lenient'): Promise<string> {
  await page.getByRole('button', { name: /^עוד עבור / }).first().click();
  await page.getByRole('menuitem', { name: 'התחלה עם הגדרות…' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('select[name=geofenceMode]').selectOption(mode);
  await dialog.getByRole('button', { name: 'התחלת שיעור' }).click();
  await page.waitForURL(/\/lesson\/\w+/);
  return lessonId(page);
}

export const lessonId = (page: Page) => new URL(page.url()).pathname.split('/').pop()!;

/** Ends the lesson from its page: the button, then the confirmation dialog. */
export async function endLesson(page: Page) {
  await page.getByRole('button', { name: 'סיום שיעור' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'סיום השיעור' }).click();
}

/**
 * The lesson and course pages keep their content in tabs. The name may be followed by a badge ("שיעור" + live dot)
 * but not by more letters ("שיעורי בית").
 */
export const openTab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}(?!\\S)`) }).click();

/** The token the projector would show right now. */
export const qrToken = (lecturer: Page, sessionId: string): Promise<string> =>
  lecturer.evaluate(async (id) => {
    const { token } = JSON.parse(localStorage.getItem('pocketbase_auth')!);
    return (await (await fetch(`/api/sessions/${id}/qr`, { headers: { Authorization: `Bearer ${token}` } })).json()).token;
  }, sessionId);

/** Calls the API as the logged-in user of `page` (JSON body). */
export const apiAs = (page: Page, method: string, path: string, body?: unknown) =>
  page.evaluate(
    async ({ method, path, body }) => {
      const { token } = JSON.parse(localStorage.getItem('pocketbase_auth')!);
      const res = await fetch(`/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    { method, path, body },
  );

/** Publishes a homework PDF through the API (multipart) and returns the assignment's id. */
export const publishHomework = (lecturer: Page, courseId: string, title: string, sessionId?: string): Promise<string> =>
  lecturer.evaluate(
    async ({ courseId, title, sessionId }) => {
      const { token } = JSON.parse(localStorage.getItem('pocketbase_auth')!);
      const form = new FormData();
      form.set('title', title);
      if (sessionId) form.set('sessionId', sessionId);
      form.set('file', new File(['%PDF-1.4\n% homework\n'], 'hw.pdf', { type: 'application/pdf' }));
      const res = await fetch(`/api/courses/${courseId}/assignments`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
      const body = await res.json();
      return body.id ?? body.assignment?.id;
    },
    { courseId, title, sessionId },
  );

export async function checkIn(student: Page, token: string) {
  await student.goto(`/c/${token}`);
  await expect(student.getByText('הנוכחות נרשמה')).toBeVisible({ timeout: 15_000 });
}
