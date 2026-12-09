// Joins the windows recorded by demo-recording.spec.ts into one 1080p video: an opening card, then the lecturer on the
// left and the phones on the right (each starting when its window opened) with a caption per step, then a closing card
// with the measured numbers. Also writes a thumbnail. Needs ffmpeg on PATH.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.env.DEMO_VIDEO ?? fileURLToPath(new URL('../../demo-video', import.meta.url));
const { windows, steps } = JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8'));
const run = JSON.parse(readFileSync(new URL('../../docs/assets/demo-run.json', import.meta.url), 'utf8'));
const out = join(dir, 'classpulse-demo.mp4');
const thumb = join(dir, 'classpulse-demo.png');

const W = 1920, H = 1080, TOP = 150, BG = '0x09090b';
const INTRO = 4, OUTRO = 6;
const FONT = "fontfile='C\\:/Windows/Fonts/segoeui.ttf'";
const BOLD = "fontfile='C\\:/Windows/Fonts/segoeuib.ttf'";
const slots = [{ x: 40, w: 1120 }, { x: 1200, w: 340 }, { x: 1560, w: 340 }];
const zero = windows[0].at;
const seconds = (ms) => ((ms - zero) / 1000 + INTRO).toFixed(2);
// A plain apostrophe would close the quoted drawtext value, and a colon must be escaped even inside the quotes.
const text = (s) => `'${s.replaceAll("'", '’').replaceAll(':', '\\:').replaceAll('%', '\\%')}'`;

const probe = (file, entry) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', entry, '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim();
const clips = windows.map((w, i) => {
  const [width, height] = probe(w.video, 'stream=width,height').split(',').map(Number);
  return { ...w, ...slots[i], h: Math.round((slots[i].w * height) / width / 2) * 2, start: seconds(w.at), dur: Number(probe(w.video, 'format=duration')) };
});
const demoEnd = Math.max(...clips.map((c) => Number(c.start) + c.dur));
const total = (demoEnd + OUTRO).toFixed(2);

const graph = [`color=c=${BG}:s=${W}x${H}:r=30:d=${total}[base]`];
let last = 'base';
clips.forEach((c, i) => {
  graph.push(`[${i}:v]fps=30,scale=${c.w}:${c.h},setpts=PTS-STARTPTS+${c.start}/TB[v${i}]`);
  graph.push(`[${last}][v${i}]overlay=${c.x}:${TOP}:eof_action=repeat[o${i}]`);
  last = `o${i}`;
});

const card = (from, to, lines) => [
  `drawbox=x=0:y=0:w=iw:h=ih:color=${BG}@1:t=fill:enable='between(t,${from},${to})'`,
  ...lines.map(
    ([s, size, y, color = 'white', font = FONT]) => `drawtext=${font}:text=${text(s)}:fontsize=${size}:fontcolor=${color}:x=(w-tw)/2:y=${y}:enable='between(t,${from},${to})'`,
  ),
];
const a = run.attendance, p = run.poll;
const draw = [
  `drawtext=${FONT}:text=${text('ClassPulse · backup demo, recorded on the mock AI')}:fontsize=22:fontcolor=0xa1a1aa:x=(w-tw)/2:y=96`,
  ...clips.map((c) => `drawtext=${FONT}:text=${text(c.label)}:fontsize=26:fontcolor=0xd4d4d8:x=${c.x}+(${c.w}-tw)/2:y=${TOP + c.h + 14}:enable='gte(t,${c.start})'`),
  ...steps.map((s, i) => {
    const end = i + 1 < steps.length ? seconds(steps[i + 1].at) : demoEnd.toFixed(2);
    return `drawtext=${FONT}:text=${text(s.caption)}:fontsize=40:fontcolor=white:x=(w-tw)/2:y=36:enable='between(t,${seconds(s.at)},${end})'`;
  }),
  ...card(0, INTRO, [
    ['ClassPulse', 120, 330, 'white', BOLD],
    ['One web app for the in-person lecture', 48, 500],
    ['Attendance that is hard to fake · a live channel from the class · AI after class', 34, 590, '0xa1a1aa'],
    ['On every student’s phone, nothing to install', 34, 650, '0xa1a1aa'],
  ]),
  ...card(demoEnd.toFixed(2), total, [
    ['Measured', 64, 230, 'white', BOLD],
    [`Local run, 8 students: ${a.checkedIn}/8 checked in, ${a.flaggedByLocation} flagged by location, ${p.votes}/8 voted`, 36, 360],
    ['CI on every push: 230 unit and component · 31 integration · 12 browser scenarios on Chromium and WebKit', 34, 440, '0xd4d4d8'],
    ['0 serious accessibility violations · 140 KB of JavaScript to open the app on a phone', 34, 500, '0xd4d4d8'],
    ['77 requirements traced to tests · 80 check-ins in 30 s at server p95 183 ms', 34, 560, '0xd4d4d8'],
    ['classpulse.giladautomation.com', 44, 700, 'white', BOLD],
  ]),
];
graph.push(`[${last}]${draw.join(',')}[out]`);

const script = join(dir, 'compose.filter');
writeFileSync(script, graph.join(';\n'));
execFileSync(
  'ffmpeg',
  ['-y', '-v', 'error', ...clips.flatMap((c) => ['-i', c.video]), '-/filter_complex', script, '-map', '[out]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
  { stdio: 'inherit' },
);
// The thumbnail: the end of the poll step, when the revealed answer is on the lecturer's screen and on both phones.
const endStep = steps.find((s) => s.caption.startsWith('5')) ?? steps.at(-1);
execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(Number(seconds(endStep.at)) - 2), '-i', out, '-frames:v', '1', thumb]);
console.log(`${out} (${total} s), ${thumb}`);
