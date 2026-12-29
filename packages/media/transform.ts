import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { which } from '../core/which';
import type { Job } from './index';

export class HelperError extends Error {
  constructor(message: string, readonly hint: string) {
    super(message);
  }
}

function sheet(inputs: number) {
  const tile = 'scale=256:256:force_original_aspect_ratio=decrease,pad=256:256:(ow-iw)/2:(oh-ih)/2:white,setsar=1';
  if (inputs === 1) return ['-vf', tile];
  const cols = Math.ceil(Math.sqrt(inputs));
  const filters = [];
  const layout = [];
  for (let i = 0; i < inputs; i++) {
    filters.push(`[${i}:v:0]${tile}[t${i}]`);
    layout.push(`${(i % cols) * 256}_${Math.floor(i / cols) * 256}`);
  }
  const tiles = filters.map((_, i) => `[t${i}]`).join('');
  filters.push(`${tiles}xstack=inputs=${inputs}:layout=${layout.join('|')}:fill=white`);
  return ['-filter_complex', filters.join(';')];
}

export function transform(job: Job, work: string): string[] | undefined {
  function run(binary: 'ffmpeg' | 'pdftoppm' | 'weasyprint', args: string[]) {
    const dependency = {
      ffmpeg: job.command === 'webp' ? 'ffmpeg with libwebp' : 'ffmpeg',
      pdftoppm: 'pdftoppm from poppler-utils',
      weasyprint: 'weasyprint with --allowed-protocols support',
    }[binary];
    const executable = which(binary);
    if (!executable) throw new HelperError(`missing helper: ${binary}`, `Install ${dependency} on PATH`);
    const result = spawnSync(path.resolve(executable), args, {
      cwd: work, encoding: 'utf8', timeout: 120_000, killSignal: 'SIGKILL',
      env: { ...process.env, TMPDIR: work, XDG_CACHE_HOME: work },
    });
    if (result.error || result.status !== 0) {
      const reason = result.error?.message ?? result.signal ?? `exit ${result.status}`;
      throw new HelperError(
        `${binary} failed during ${job.command} (${reason})`,
        `Check the input and run ${binary} directly for diagnostics`,
      );
    }
    return result.stdout;
  }

  function sequence(prefix: string) {
    const files = fs.readdirSync(work).filter(file => file.startsWith(prefix) && file.endsWith('.png'));
    if (!files.length) throw new Error('no images produced');
    return files.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  }

  const input = job.inputs[0]!;
  if (job.command === 'pdf-png') {
    run('pdftoppm', ['-png', '-r', '96', input, 'page']);
    return sequence('page-');
  }
  if (job.command === 'html-png') {
    run('weasyprint', ['--allowed-protocols', 'file,data', input, 'page.pdf']);
    run('pdftoppm', ['-png', '-r', '96', '-singlefile', 'page.pdf', 'out']);
    return ['out.png'];
  }

  const sources = job.inputs.flatMap(file => ['-protocol_whitelist', 'file', '-threads', '1', '-i', file]);
  const ffmpeg = (...args: string[]) => run('ffmpeg', [
    '-nostdin', '-v', 'error', '-y', '-filter_threads', '1', '-filter_complex_threads', '1', ...sources, ...args,
  ]);
  const still = ['-frames:v', '1', '-threads', '1', '-map_metadata', '-1'];
  if (job.command === 'webp') {
    // Keep the best fitting encode while searching the integer quality range.
    let low = 0;
    let high = 100;
    const candidate = path.join(work, 'candidate.webp');
    const output = path.join(work, 'out.webp');
    while (low <= high) {
      const quality = Math.floor((low + high) / 2);
      ffmpeg(...still, '-c:v', 'libwebp', '-quality', String(quality), 'candidate.webp');
      if (fs.statSync(candidate).size <= job.limit) {
        fs.renameSync(candidate, output);
        low = quality + 1;
      } else {
        high = quality - 1;
      }
    }
    return fs.existsSync(output) ? ['out.webp'] : undefined;
  }

  if (job.command === 'keyframes') {
    // Count decoded frames, then normalize timestamps to one second and resample.
    // A final clone closes the last interval even for a single-frame clip.
    const progress = ffmpeg('-map', '0:V:0', '-progress', 'pipe:1', '-f', 'null', '-');
    const total = Number([...progress.matchAll(/^frame=(\d+)/gm)].at(-1)?.[1]);
    if (!total) throw new Error('no video frames found');
    const filter = `tpad=stop_mode=clone:stop=1,settb=1/${total},setpts=N,fps=${job.count}`;
    ffmpeg('-map', '0:V:0', '-vf', filter, '-frames:v', String(job.count), '-threads', '1', 'frame-%03d.png');
    const files = sequence('frame-');
    if (files.length !== job.count) throw new Error('ffmpeg produced an incomplete frame sequence');
    return files;
  }

  const filter = job.command === 'sheet' ? sheet(job.inputs.length) : ['-vf', `scale=${job.width}:${job.height},setsar=1`];
  ffmpeg(...filter, ...still, 'out.png');
  return ['out.png'];
}
