import { execFile } from 'node:child_process';
import { readdir, rm, stat } from 'node:fs/promises';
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

export type Clip = { path: string; width: number; height: number; seconds: number };

/**
 * A video an agent made, as one file Telegram plays anywhere and takes from a bot. A film that
 * already fits is only repacked, so its picture stays exactly as it was rendered.
 */
export async function clip(
  path: string,
  target: string,
  options: { ffmpeg: string; maxBytes: number },
): Promise<Clip | null> {
  const { ffmpeg, maxBytes } = options;
  const probe = ffmpeg.includes('/') ? join(dirname(ffmpeg), 'ffprobe') : 'ffprobe';
  const look = async (file: string) => {
    const { stdout } = await run(
      probe,
      [
        ...safe,
        ...['-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height'],
        ...['-show_entries', 'format=duration', '-of', 'json', file],
      ],
      { timeout: 30_000 },
    );
    const found = JSON.parse(stdout) as {
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        pix_fmt?: string;
        width?: number;
        height?: number;
      }>;
      format?: { duration?: string };
    };
    return {
      video: found.streams?.find((stream) => stream.codec_type === 'video'),
      audio: found.streams?.find((stream) => stream.codec_type === 'audio'),
      seconds: Number(found.format?.duration) || 0,
    };
  };
  const { video, audio, seconds } = await look(path);
  if (!video || !seconds) return null;
  const out = ['-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-movflags', '+faststart'];
  const make = (how: string[]) =>
    run(ffmpeg, ['-nostdin', '-y', ...safe, '-i', path, ...how, ...out, target], {
      timeout: 40 * 60_000,
    });
  const done = async (): Promise<Clip> => {
    const made = await look(target);
    return {
      path: target,
      width: made.video?.width ?? 0,
      height: made.video?.height ?? 0,
      seconds: made.seconds,
    };
  };
  const plain =
    video.codec_name === 'h264' &&
    video.pix_fmt === 'yuv420p' &&
    (!audio || audio.codec_name === 'aac');
  if (plain && (await stat(path)).size <= maxBytes) {
    await make(['-c', 'copy']);
    if ((await stat(target)).size <= maxBytes) return done();
  }
  for (const room of [0.93, 0.8]) {
    const rate = Math.min(((maxBytes * 8) / seconds) * room - 170_000, 12_000_000);
    if (rate < 350_000) return null; // Hours of video: it would be a blur.
    const side = rate < 2_200_000 ? 1280 : 1920;
    await make([
      ...[
        '-vf',
        `scale='min(${side},iw)':'min(${side},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p`,
      ],
      ...['-c:v', 'libx264', '-preset', 'medium', '-b:v', String(Math.round(rate))],
      ...['-maxrate', String(Math.round(rate * 1.4)), '-bufsize', String(Math.round(rate * 2))],
      ...['-c:a', 'aac', '-b:a', '160k'],
    ]);
    if ((await stat(target)).size <= maxBytes) return done();
  }
  return null;
}
