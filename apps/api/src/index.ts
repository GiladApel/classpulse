import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { buildProductionContainer } from './container.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // No .env in Docker — env comes from compose.
}

const cfg = loadConfig();
const container = await buildProductionContainer(cfg);
const app = createApp(container);
const stuck = (await container.recordings.recoverInterrupted()) + (await container.homework.recoverInterrupted());
if (stuck) console.warn(`Marked ${stuck} interrupted AI job(s) as failed`);
serve({ fetch: app.fetch, port: cfg.port }, ({ port }) => console.log(`ClassPulse API on :${port} (LLM: ${cfg.ai.provider})`));

// Challenges and timed polls close on their own when their time runs out.
let closing = false;
setInterval(async () => {
  if (closing) return;
  closing = true;
  try {
    await container.challenges.closeExpired();
    await container.polls.closeExpired();
  } catch (e) {
    console.error('closeExpired failed:', e);
  } finally {
    closing = false;
  }
}, 2000);

// A lesson the lecturer forgot to end would stay "live now" and stretch its lecture timeline over a whole day.
const endForgotten = () => container.sessions.endForgotten().then((n) => n && console.log(`Ended ${n} lesson(s) left open`), (e) => console.error('endForgotten failed:', e));
endForgotten();
setInterval(endForgotten, 60_000);

// Class photos are deleted a day after their lesson ends (privacy: students see them unblurred).
const purgePhotos = () => container.sessions.purgeOldPhotos().then((n) => n && console.log(`Deleted the class photos of ${n} lesson(s)`), (e) => console.error('purgeOldPhotos failed:', e));
purgePhotos();
setInterval(purgePhotos, 60_000);
