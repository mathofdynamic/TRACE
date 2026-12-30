import { execFile } from 'node:child_process';
import { readdir, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const moving = /^(video\/|image\/gif$)/i;
export const isMoving = (file: { name: string; mime?: string }) =>
  file.mime ? moving.test(file.mime) : /\.(mp4|mov|webm|mkv|gif)$/i.test(file.name);

// The file comes from a chat: only real containers, never playlists that point to other files.
const safe = [
  '-v',
  'error',
  '-protocol_whitelist',
  'file',
  '-format_whitelist',
  'mov,matroska,webm,gif,avi',
];

const pictures = ['-v', 'error', '-protocol_whitelist', 'file'];
const formats = ['-format_whitelist', 'png_pipe,jpeg_pipe,webp_pipe,gif'];

/**
 * A picture an agent made, small enough to pass on. Drawing it anew also drops everything hidden in
 * the file and proves that it is a picture. Null when Telegram would not show it.
 */
export async function picture(path: string, ffmpeg: string, maxBytes = 1_900_000) {
  for (const [side, quality] of [
    [2400, 3],
    [1600, 6],
    [1280, 12],
  ] as const) {
    const { stdout } = await run(
      ffmpeg,
      [
        ...['-nostdin', ...pictures, ...formats, '-i', path, '-filter_complex'],
        // Transparent parts become white instead of black.
        `[0:v]scale='min(${side},iw)':'min(${side},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=rgba,split[a][b];[a]drawbox=color=white@1:t=fill:replace=1[c];[c][b]overlay,format=yuvj420p`,
        ...['-frames:v', '1', '-q:v', String(quality), '-f', 'mjpeg', 'pipe:1'],
      ],
      { timeout: 30_000, encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 },
    );
    const { width, height } = jpegSize(stdout);
    if (!width || !height || Math.max(width / height, height / width) > 19) return null;
    if (stdout.length <= maxBytes) return new Uint8Array(stdout);
  }
  return null;
}

/** Reads the size from the frame header of a JPEG. */
export function jpegSize(bytes: Buffer) {
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; ) {
    const marker = bytes[at + 1]!;
    if (marker >= 0xc0 && marker <= 0xc2)
      return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  return { width: 0, height: 0 };
}

/** Still pictures spread over a clip, because an agent can look at pictures but not play a video. */
export async function stills(path: string, options: { ffmpeg: string; count: number }) {
  const { ffmpeg, count } = options;
  const name = basename(path).replace(/\.[^.]*$/, '');
  const folder = dirname(path);
  const probe = join(dirname(ffmpeg), 'ffprobe');
  const seconds = await run(
    ffmpeg.includes('/') ? probe : 'ffprobe',
    [...safe, '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
    { timeout: 20_000 },
  ).then(({ stdout }) => Number(stdout.trim()) || 0);
  const rate = seconds > 0 ? `fps=${count}/${seconds.toFixed(3)},` : '';
  try {
    await run(
      ffmpeg,
      [
        '-nostdin',
        ...safe,
        '-i',
        path,
        '-vf',
        `${rate}scale='min(1280,iw)':-2`,
        '-frames:v',
        String(count),
        join(folder, `${name}-still-%02d.png`),
      ],
      { timeout: 60_000 },
    );
  } catch (error) {
    for (const file of await readdir(folder))
      if (file.startsWith(`${name}-still-`)) await rm(join(folder, file), { force: true });
    throw error;
  }
  const files = (await readdir(folder)).filter((file) => file.startsWith(`${name}-still-`)).sort();
  return { seconds, files: files.map((file) => join(folder, file)) };
}
