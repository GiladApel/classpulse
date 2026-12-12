// Speaks every line of narration.json with a neural voice (edge-tts: `pip install edge-tts`) into demo-video/voice/,
// and writes voice.json: each line's file, text and length. demo-recording.spec.ts holds each step at least as long as
// its narration, and compose.mjs lays the audio and the subtitles over the video.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.env.DEMO_VIDEO ?? fileURLToPath(new URL('../../demo-video', import.meta.url));
const voiceDir = join(dir, 'voice');
mkdirSync(voiceDir, { recursive: true });
const script = JSON.parse(readFileSync(new URL('./narration.json', import.meta.url), 'utf8'));

const duration = (file) =>
  Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());

// The free service sometimes drops a request; a short wait and a retry is enough.
function tts(say, file, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      return execFileSync('python', ['-m', 'edge_tts', '--voice', script.voice, `--rate=${script.rate}`, '--text', say, '--write-media', file], { stdio: 'pipe' });
    } catch (e) {
      if (i >= tries) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000 * i);
    }
  }
}

function speak(id, lines) {
  return lines.map((line, i) => {
    const { text, say } = typeof line === 'string' ? { text: line, say: line } : line;
    const file = join(voiceDir, `${id}-${i}.mp3`);
    const stamp = join(voiceDir, `${id}-${i}.txt`);
    // Re-speak only a line whose words or voice changed.
    const key = `${script.voice}|${script.rate}|${say}`;
    if (!existsSync(file) || !existsSync(stamp) || readFileSync(stamp, 'utf8') !== key) {
      tts(say, file);
      writeFileSync(stamp, key);
    }
    return { file, text, sec: duration(file) };
  });
}

const out = {
  intro: speak('intro', script.intro),
  steps: Object.fromEntries(Object.entries(script.steps).map(([id, s]) => [id, { title: s.title, lines: speak(id, s.lines) }])),
  outro: speak('outro', script.outro),
};
writeFileSync(join(dir, 'voice.json'), JSON.stringify(out, null, 2));
const total = (lines) => lines.reduce((t, l) => t + l.sec, 0);
const all = total(out.intro) + total(out.outro) + Object.values(out.steps).reduce((t, s) => t + total(s.lines), 0);
console.log(`voice.json: ${Object.keys(out.steps).length} steps, ${all.toFixed(1)} s of narration`);
