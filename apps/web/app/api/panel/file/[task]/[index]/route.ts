import { refusePanel, relayFailure, relayFetch } from '../../../../../../lib/relay';

/** Only raster images are shown; anything else would be a file from a chat running on our origin. */
function imageType(bytes: Uint8Array) {
  const starts = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45) return 'image/webp';
  return null;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ task: string; index: string }> },
) {
  const { refusal } = await refusePanel(request.headers);
  if (refusal) return refusal;
  const { task, index } = await params;
  // `r0` is the first picture of the result, `0` the first file of the request.
  const place = /^(r?)(\d{1,2})$/.exec(index);
  if (!/^\d+$/.test(task) || !place) return new Response(null, { status: 404 });
  try {
    const bytes = new Uint8Array(
      await (
        await relayFetch(`/panel/${place[1] ? 'shots' : 'files'}/${task}/${place[2]}`)
      ).arrayBuffer(),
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
