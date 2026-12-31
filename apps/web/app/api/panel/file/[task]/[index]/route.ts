import { refusePanel, relayFailure, relayRead } from '../../../../../../lib/relay';

/** Only raster images are shown; anything else would be a file from a chat running on our origin. */
function imageType(bytes: Uint8Array) {
  const starts = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  return null;
}

/** Browsers ask for parts of a video, and some play nothing when they do not get them. */
function playable(bytes: Uint8Array<ArrayBuffer>, range: string | null) {
  const headers = {
    'content-type': 'video/mp4',
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=86400',
  };
  const asked = /^bytes=(\d+)-(\d*)$/.exec(range ?? '');
  if (!asked) return new Response(bytes, { headers });
  const from = Number(asked[1]);
  const to = Math.min(asked[2] ? Number(asked[2]) : bytes.length - 1, bytes.length - 1);
  if (from > to)
    return new Response(null, {
      status: 416,
      headers: { 'content-range': `bytes */${bytes.length}` },
    });
  return new Response(bytes.subarray(from, to + 1), {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${from}-${to}/${bytes.length}` },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ task: string; index: string }> },
) {
  const { refusal } = await refusePanel(request.headers);
  if (refusal) return refusal;
  const { task, index } = await params;
  // `v0` is the first video of the result.
  const video = /^v(\d)$/.exec(index);
  if (/^\d+$/.test(task) && video)
    try {
      // A film may take a while; asking twice too early would only make it slower.
      const { bytes } = await relayRead(`/panel/clips/${task}/${video[1]}`, [0, 7_000]);
      // Every MP4 names itself right behind its first length.
      if (String.fromCharCode(...bytes.subarray(4, 8)) !== 'ftyp')
        return new Response(null, { status: 415 });
      return playable(bytes, request.headers.get('range'));
    } catch (error) {
      return relayFailure(error);
    }
  // `r0` is the first picture of the result, `0` the first file of the request.
  const place = /^(r?)(\d{1,2})$/.exec(index);
  if (!/^\d+$/.test(task) || !place) return new Response(null, { status: 404 });
  try {
    const { bytes } = await relayRead(
      `/panel/${place[1] ? 'shots' : 'files'}/${task}/${place[2]}`,
      [0, 2_500, 6_000],
    );
    const type = imageType(bytes);
    if (!type) return new Response(null, { status: 415 });
    return new Response(bytes, {
      headers: { 'content-type': type, 'cache-control': 'private, max-age=86400' },
    });
  } catch (error) {
    return relayFailure(error);
  }
}
