/**
 * Field test T11: the face detector the server falls back to (YuNet, FaceCounter) against the model (PeopleDetector)
 * on the same class photos, normalised as the app does. Also widens T2 from one photo to every photo given.
 *
 *   npx tsx spikes/headcount/faces.mts <photo.jpg> [photo.jpg ...]
 *
 * Needs GEMINI_API_KEY in the repo's .env. Class photos are not committed (they show real people).
 * Appends one line per photo to results-faces.jsonl and writes <photo>.faces.jpg (green: faces as person boxes,
 * yellow: the model's boxes).
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { FaceCounter } from '../../apps/api/src/ai/FaceCounter.js';
import { GeminiProvider } from '../../apps/api/src/ai/GeminiProvider.js';
import type { Detection } from '../../apps/api/src/ai/PeopleCounter.js';
import { PeopleDetector } from '../../apps/api/src/ai/PeopleDetector.js';
import { SharpImageProcessor } from '../../apps/api/src/infra/ImageProcessor.js';

const HERE = import.meta.dirname;
const ROOT = join(HERE, '../..');
process.loadEnvFile(join(ROOT, '.env'));
const sharp = createRequire(join(ROOT, 'apps/api/package.json'))('sharp');

const photos = process.argv.slice(2);
if (photos.length === 0) throw new Error('usage: faces.mts <photo.jpg> [photo.jpg ...]');
const model = new PeopleDetector(new GeminiProvider(process.env.GEMINI_API_KEY!, process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite'));
const faces = new FaceCounter();

const timed = async (fn: () => Promise<Detection>) => {
  const started = Date.now();
  try {
    return { detection: await fn(), ms: Date.now() - started };
  } catch (e) {
    return { error: (e as Error).message.slice(0, 120), ms: Date.now() - started };
  }
};

for (const photo of photos) {
  const img = await new SharpImageProcessor().normalize(readFileSync(photo));
  const { width = 0, height = 0 } = await sharp(img).metadata();
  const ai = await timed(() => model.detect({ mimeType: 'image/jpeg', data: img }));
  const yunet = await timed(() => faces.detect({ mimeType: 'image/jpeg', data: img }));
  const line = { photo: basename(photo), model: ai.detection?.count ?? ai.error, modelMs: ai.ms, faces: yunet.detection?.count ?? yunet.error, facesMs: yunet.ms };
  appendFileSync(join(HERE, 'results-faces.jsonl'), `${JSON.stringify(line)}\n`);
  console.log(line);

  const rect = (b: { x: number; y: number; w: number; h: number }, color: string) =>
    `<rect x="${b.x * width}" y="${b.y * height}" width="${b.w * width}" height="${b.h * height}" fill="none" stroke="${color}" stroke-width="3"/>`;
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${(ai.detection?.boxes ?? []).map((b) => rect(b, '#ff0')).join('')}${(yunet.detection?.boxes ?? []).map((b) => rect(b, '#0f6')).join('')}</svg>`;
  writeFileSync(`${photo}.faces.jpg`, await sharp(img).composite([{ input: Buffer.from(svg) }]).jpeg().toBuffer());
}
