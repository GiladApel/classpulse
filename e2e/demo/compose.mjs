// Joins the windows recorded by demo-recording.spec.ts into one narrated 1080p video: an opening card, then the
// lecturer on the left and the phones on the right (each starting when its window opened), the step title on top, the
// voice from voice.mjs with its subtitles at the bottom, then a closing card with the measured numbers. Also writes a
// thumbnail. Needs ffmpeg on PATH.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.env.DEMO_VIDEO ?? fileURLToPath(new URL('../../demo-video', import.meta.url));
const { windows, cues } = JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8'));
const voice = JSON.parse(readFileSync(join(dir, 'voice.json'), 'utf8'));
const run = JSON.parse(readFileSync(new URL('../../docs/assets/demo-run.json', import.meta.url), 'utf8'));
const out = join(dir, 'classpulse-demo.mp4');
// Recorded at a pace that is easy to follow live, then played 1.5x faster (the voice keeps its pitch).
const SPEED = 1.5;
const raw = join(dir, 'classpulse-demo-1x.mp4');
const thumb = join(dir, 'classpulse-demo.png');

const W = 1920, H = 1080, TOP = 130, BG = '0x09090b', GAP = 0.35, LEAD = 0.6;
const FONT = "fontfile='C\\:/Windows/Fonts/segoeui.ttf'";
const BOLD = "fontfile='C\\:/Windows/Fonts/segoeuib.ttf'";
const slots = [{ x: 40, w: 1120 }, { x: 1200, w: 340 }, { x: 1560, w: 340 }];
const spoken = (lines) => lines.reduce((t, l) => t + l.sec + GAP, 0);
const INTRO = LEAD + spoken(voice.intro) + 0.8;
const OUTRO = LEAD + spoken(voice.outro) + 1.5;
const zero = windows[0].at;
const seconds = (ms) => (ms - zero) / 1000 + INTRO;
const fixed = (s) => s.toFixed(2);
// A plain apostrophe would close the quoted drawtext value, and a colon must be escaped even inside the quotes.
const text = (s) => `'${s.replaceAll("'", '’').replaceAll(':', '\\:').replaceAll('%', '\\%')}'`;

const probe = (file, entry) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', entry, '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim();
const clips = windows.map((w, i) => {
  const [width, height] = probe(w.video, 'stream=width,height').split(',').map(Number);
  return { ...w, ...slots[i], h: Math.round((slots[i].w * height) / width / 2) * 2, start: seconds(w.at), dur: Number(probe(w.video, 'format=duration')) };
});

// Every narrated line with its start time: the intro and outro play one after another, a step line at its cue.
const lines = [];
const inSequence = (list, from) => {
  let t = from;
  for (const l of list) {
    lines.push({ ...l, at: t });
    t += l.sec + GAP;
  }
};
inSequence(voice.intro, LEAD);
for (const c of cues) lines.push({ ...voice.steps[c.step].lines[c.line], at: seconds(c.at) });
// The demo ends shortly after its last line: the windows keep recording while the test closes them.
const demoEnd = Math.max(...lines.map((l) => l.at + l.sec)) + 2.5;
inSequence(voice.outro, demoEnd + LEAD);
const total = demoEnd + OUTRO;

const graph = [`color=c=${BG}:s=${W}x${H}:r=30:d=${fixed(total)}[base]`];
let last = 'base';
clips.forEach((c, i) => {
  graph.push(`[${i}:v]fps=30,scale=${c.w}:${c.h},setpts=PTS-STARTPTS+${fixed(c.start)}/TB[v${i}]`);
  graph.push(`[${last}][v${i}]overlay=${c.x}:${TOP}:eof_action=repeat[o${i}]`);
  last = `o${i}`;
});

const card = (from, to, rows) => [
  `drawbox=x=0:y=0:w=iw:h=ih:color=${BG}@1:t=fill:enable='between(t,${fixed(from)},${fixed(to)})'`,
  ...rows.map(
    ([s, size, y, color = 'white', font = FONT]) => `drawtext=${font}:text=${text(s)}:fontsize=${size}:fontcolor=${color}:x=(w-tw)/2:y=${y}:enable='between(t,${fixed(from)},${fixed(to)})'`,
  ),
];
// The step title stays from the step's first line until the next step starts.
const firsts = cues.filter((c) => c.line === 0);
const titles = firsts.map((c, i) => ({ title: voice.steps[c.step].title, from: seconds(c.at), to: i + 1 < firsts.length ? seconds(firsts[i + 1].at) : demoEnd }));
const a = run.attendance, p = run.poll;
const draw = [
  ...clips.map((c) => `drawtext=${FONT}:text=${text(c.label)}:fontsize=26:fontcolor=0xd4d4d8:x=${c.x}+(${c.w}-tw)/2:y=${TOP + c.h + 12}:enable='gte(t,${fixed(c.start)})'`),
  ...titles.map((s) => `drawtext=${BOLD}:text=${text(s.title)}:fontsize=46:fontcolor=white:x=(w-tw)/2:y=40:enable='between(t,${fixed(s.from)},${fixed(s.to)})'`),
  ...card(0, INTRO, [
    ['ClassPulse', 120, 300, 'white', BOLD],
    ['One web app for the in-person lecture', 48, 470],
    ['Attendance that is hard to fake · a live channel from the class · AI after class', 34, 560, '0xa1a1aa'],
    ['On every student’s phone, nothing to install', 34, 620, '0xa1a1aa'],
  ]),
  ...card(demoEnd, total, [
    ['Tested on every change', 64, 200, 'white', BOLD],
    ['257 unit and component tests · 36 integration tests on the real database', 36, 340],
    ['12 browser scenarios on Chromium and WebKit · 0 serious accessibility violations', 36, 400],
    [`78 requirements traced to tests · a local run with 8 students: ${a.checkedIn}/8 checked in, ${p.votes}/8 voted`, 32, 470, '0xd4d4d8'],
    ['80 check-ins in 30 s at server p95 183 ms · 140 KB of JavaScript to open the app', 32, 525, '0xd4d4d8'],
    ['classpulse.giladautomation.com', 48, 660, 'white', BOLD],
  ]),
  // Subtitles: each narrated line while it is heard.
  ...lines.map(
    (l) =>
      `drawtext=${FONT}:text=${text(l.text)}:fontsize=34:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=14:x=(w-tw)/2:y=${H - 78}:enable='between(t,${fixed(l.at)},${fixed(l.at + l.sec)})'`,
  ),
];
graph.push(`[${last}]${draw.join(',')}[out]`);

// The voice: every line delayed to its start, mixed without lowering the volume.
const audioBase = clips.length;
lines.forEach((l, i) => {
  const ms = Math.round(l.at * 1000);
  graph.push(`[${audioBase + i}:a]aresample=48000,adelay=${ms}|${ms}[a${i}]`);
});
graph.push(`${lines.map((_, i) => `[a${i}]`).join('')}amix=inputs=${lines.length}:normalize=0:duration=longest,apad,atrim=0:${fixed(total)}[aout]`);

const script = join(dir, 'compose.filter');
writeFileSync(script, graph.join(';\n'));
execFileSync(
  'ffmpeg',
  ['-y', '-v', 'error', ...clips.flatMap((c) => ['-i', c.video]), ...lines.flatMap((l) => ['-i', l.file]), '-/filter_complex', script,
    '-map', '[out]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-t', fixed(total), '-movflags', '+faststart', raw],
  { stdio: 'inherit' },
);
// The thumbnail: the class check, when the flagged record is on the lecturer's screen.
const flagged = cues.find((c) => c.step === 'antifraud' && c.line === 4) ?? cues.at(-1);
execFileSync(
  'ffmpeg',
  ['-y', '-v', 'error', '-i', raw, '-filter_complex', `[0:v]setpts=PTS/${SPEED},fps=30[v];[0:a]atempo=${SPEED}[a]`, '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out],
  { stdio: 'inherit' },
);
execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', fixed(seconds(flagged.at) + 6), '-i', raw, '-frames:v', '1', thumb]);
console.log(`${out} (${fixed(total / SPEED)} s at ${SPEED}x), ${thumb}`);
