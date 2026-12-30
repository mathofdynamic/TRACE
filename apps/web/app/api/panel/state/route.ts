import { loadState, refusePanel, relayFailure } from '../../../../lib/relay';

export async function GET(request: Request) {
  const { refusal } = await refusePanel(request.headers);
  if (refusal) return refusal;
  const days = Number(new URL(request.url).searchParams.get('days')) || 14;
  try {
    return Response.json(await loadState(days), { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    return relayFailure(error);
  }
}
