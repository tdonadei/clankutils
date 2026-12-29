import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { EXIT_CHECK, EXIT_RUNTIME, EXIT_USAGE } from '../core/exit';
import { writeToolFailure, writeToolSuccess, type ToolModule } from '../core/tool';
import { HelperError, transform } from './transform';

const usage = `media
Transform local files. Print one absolute output path per line.

Usage:
  clank media webp <input> --target-kb <n> [--out <path>] [--json]
  clank media resize <input> --width <n> [--height <n>] [--out <path>] [--json]
  clank media pdf-png <input.pdf> [--out <dir>] [--json]
  clank media sheet <images...> [--out <path>] [--json]
  clank media keyframes <video> [--count <n>] [--out <dir>] [--json]
  clank media html-png <template.html> [--out <path>] [--json]

Use positive integers. One KB is 1024 bytes. Keyframes defaults to 6.
Resize preserves aspect ratio unless height is given. All output except WebP is PNG.
Requires ffmpeg for images and video, pdftoppm for PDF, weasyprint and pdftoppm for HTML.

JSON success: {ok:true, tool:"media", data:{files:[path,...]}, meta:{duration_ms:number}}
Help data: {usage:string}
JSON failure: {ok:false, error:{code:string, message:string, hint:string}}
Exit 1 for runtime errors, 2 for usage, 3 for an unreachable WebP target.
`;

function positive(value: unknown, flag: string): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    throw new Error(`--${flag} requires a positive integer`);
  }
  return Number(value);
}

function parse(args: string[]) {
  const [command, ...rest] = args.filter(arg => arg !== '--json');
  const option = { type: 'string' } as const;
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      out: option,
      ...(command === 'webp' && { 'target-kb': option }),
      ...(command === 'resize' && { width: option, height: option }),
      ...(command === 'keyframes' && { count: option }),
    },
  });
  if (!command || !positionals.length || (command !== 'sheet' && positionals.length !== 1)) {
    throw new Error('expected a media command and its input files');
  }
  if (values.out === '' || positionals.includes('')) throw new Error('expected a nonempty path');
  const inputs = positionals.map(input => path.resolve(input));
  const { dir, name, ext } = path.parse(inputs[0]!);
  const output = (suffix: string) => path.resolve(values.out ?? path.join(dir, name + suffix));
  switch (command) {
    case 'webp':
      return {
        command, inputs, out: output(ext.toLowerCase() === '.webp' ? '-target.webp' : '.webp'),
        limit: positive(values['target-kb'], 'target-kb') * 1024,
      } as const;
    case 'resize':
      return {
        command, inputs, out: output('-resized.png'), width: positive(values.width, 'width'),
        height: values.height === undefined ? -1 : positive(values.height, 'height'),
      } as const;
    case 'sheet':
      return { command, inputs, out: output('-sheet.png') } as const;
    case 'keyframes':
      return { command, inputs, out: output('-frames'), count: positive(values.count ?? '6', 'count') } as const;
    case 'pdf-png':
      return { command, inputs, out: output('-pages') } as const;
    case 'html-png':
      return { command, inputs, out: output('.png') } as const;
    default:
      throw new Error(`unknown media command: ${command}`);
  }
}

export type Job = ReturnType<typeof parse>;

function convert(job: Job, home: string) {
  const sources = job.inputs.map(input => {
    const stat = fs.statSync(input);
    if (!stat.isFile()) throw new Error(`expected a local file: ${input}`);
    return stat;
  });
  const cache = path.join(home, 'cache', 'media');
  fs.mkdirSync(cache, { recursive: true });
  const work = fs.mkdtempSync(path.join(cache, 'run-'));
  try {
    const names = transform(job, work);
    if (!names) return;
    const multiple = job.command === 'pdf-png' || job.command === 'keyframes';
    const dir = multiple ? job.out : path.dirname(job.out);
    const files = names.map(name => multiple ? path.join(dir, name) : job.out);
    fs.mkdirSync(dir, { recursive: true });
    // Stage beside the destination so rename stays atomic even across filesystems.
    const stage = fs.mkdtempSync(path.join(dir, '.clank-media-'));
    try {
      for (const [i, name] of names.entries()) {
        const existing = fs.lstatSync(files[i]!, { throwIfNoEntry: false });
        if (existing && !existing.isFile()) throw new Error(`invalid output file: ${files[i]}`);
        if (existing && sources.some(src => src.dev === existing.dev && src.ino === existing.ino)) {
          throw new Error('output would overwrite an input file');
        }
        const source = path.join(work, name);
        if (!fs.statSync(source).size) throw new Error('empty media output');
        fs.copyFileSync(source, path.join(stage, name));
      }
      files.forEach((file, i) => fs.renameSync(path.join(stage, names[i]!), file));
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
    return files;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

export const tool: ToolModule = {
  meta: {
    name: 'media',
    phase: 2,
    status: 'available',
    summary: 'Deterministic WebP and resize to a target KB, PDF to PNG, contact sheets, keyframes, HTML to PNG',
    aliases: [],
  },
  run(args, ctx) {
    if (args.includes('--help') || args.includes('-h')) {
      return writeToolSuccess(ctx, 'media', { usage }, usage);
    }
    let job: Job;
    try {
      job = parse(args);
    } catch (error) {
      return writeToolFailure(ctx, 'usage', (error as Error).message, 'Run clank media --help', EXIT_USAGE);
    }
    try {
      const files = convert(job, ctx.home);
      if (!files) {
        return writeToolFailure(ctx, 'target_unreachable', 'WebP exceeds target size',
          'Increase --target-kb or resize the image first', EXIT_CHECK);
      }
      return writeToolSuccess(ctx, 'media', { files }, files.join('\n'));
    } catch (error) {
      const hint = error instanceof HelperError ? error.hint : 'Check input files and output permissions';
      return writeToolFailure(ctx, 'runtime', (error as Error).message, hint, EXIT_RUNTIME);
    }
  },
};
