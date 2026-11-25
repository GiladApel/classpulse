// Joins the windows recorded by demo-recording.spec.ts into one 1080p video with a caption per step:
// the lecturer on the left, the phones on the right, each starting when its window opened. Needs ffmpeg on PATH.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.env.DEMO_VIDEO ?? fileURLToPath(new URL('../../demo-video', import.meta.url));
const { windows, steps } = JSON.parse(readFileSync(join(dir, 'timeline.json'), 'utf8'));
const out = join(dir, 'classpulse-demo.mp4');

const W = 1920, H = 1080, TOP = 150, BG = '0x111827';
const FONT = "fontfile='C\\:/Windows/Fonts/segoeui.ttf'";
const slots = [{ x: 40, w: 1120 }, { x: 1200, w: 340 }, { x: 1560, w: 340 }];
const zero = windows[0].at;
const seconds = (ms) => ((ms - zero) / 1000).toFixed(2);
// A plain apostrophe would close the quoted drawtext value, and a colon must be escaped even inside the quotes.
const text = (s) => `'${s.replaceAll("'", '’').replaceAll(':', '\\:')}'`;

const probe = (file, entry) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', entry, '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim();
const clips = windows.map((w, i) => {
  const [width, height] = probe(w.video, 'stream=width,height').split(',').map(Number);
  return { ...w, ...slots[i], h: Math.round((slots[i].w * height) / width / 2) * 2, start: seconds(w.at), dur: Number(probe(w.video, 'format=duration')) };
});
const total = Math.max(...clips.map((c) => Number(c.start) + c.dur)).toFixed(2);

const graph = [`color=c=${BG}:s=${W}x${H}:r=30:d=${total}[base]`];
let last = 'base';
clips.forEach((c, i) => {
  graph.push(`[${i}:v]fps=30,scale=${c.w}:${c.h},setpts=PTS-STARTPTS+${c.start}/TB[v${i}]`);
  graph.push(`[${last}][v${i}]overlay=${c.x}:${TOP}:eof_action=repeat[o${i}]`);
  last = `o${i}`;
});
const draw = [
  `drawtext=${FONT}:text=${text('ClassPulse · backup demo, recorded on the mock AI')}:fontsize=22:fontcolor=0x9ca3af:x=(w-tw)/2:y=96`,
  ...clips.map((c) => `drawtext=${FONT}:text=${text(c.label)}:fontsize=26:fontcolor=0xd1d5db:x=${c.x}+(${c.w}-tw)/2:y=${TOP + c.h + 14}:enable='gte(t,${c.start})'`),
  ...steps.map((s, i) => {
    const end = i + 1 < steps.length ? seconds(steps[i + 1].at) : total;
    return `drawtext=${FONT}:text=${text(s.caption)}:fontsize=40:fontcolor=white:x=(w-tw)/2:y=36:enable='between(t,${seconds(s.at)},${end})'`;
  }),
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
console.log(`${out} (${total} s)`);
