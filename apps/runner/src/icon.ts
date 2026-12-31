import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ProjectConfig } from './config.js';

const run = promisify(execFile);
const usual = [
  'public/favicon.svg',
  'public/icon.svg',
  'app/icon.svg',
  'src/app/icon.svg',
  'public/icons/icon-192.png',
  'public/icon.png',
  'app/icon.png',
  'src/app/icon.png',
  'public/icon-512.png',
  'app/favicon.ico',
  'public/favicon.ico',
];
const maxSvg = 24_000;
const maxPng = 44_000;

/** A small copy of the product's logo as a data address, or nothing when it has none. */
export async function projectIcon(
  project: Pick<ProjectConfig, 'path' | 'folders' | 'area' | 'icon'>,
  ffmpeg: string,
) {
  const places = project.icon
    ? [project.icon]
    : [project.path, ...(project.folders ?? [])].flatMap((folder) =>
        usual.map((name) => join(folder, project.area ?? '', name)),
      );
  for (const place of places) {
    const file = await stat(place).catch(() => null);
    if (!file?.isFile() || !file.size) continue;
    if (place.endsWith('.svg')) {
      // Shown as an image, where scripts inside never run and nothing is loaded from outside.
      if (file.size > maxSvg) continue;
      return `data:image/svg+xml;base64,${(await readFile(place)).toString('base64')}`;
    }
    const scale = "scale='min(128,iw)':-1:flags=lanczos";
    const args = ['-loglevel', 'error', '-i', place, '-vf', scale, '-frames:v', '1'];
    const made = await run(ffmpeg, [...args, '-f', 'image2pipe', '-c:v', 'png', '-'], {
      encoding: 'buffer',
      timeout: 20_000,
      maxBuffer: 4 << 20,
    }).catch(() => null);
    if (made?.stdout.length && made.stdout.length <= maxPng)
      return `data:image/png;base64,${made.stdout.toString('base64')}`;
  }
  return undefined;
}
