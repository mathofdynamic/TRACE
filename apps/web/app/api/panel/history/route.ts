import { loadHistory, refusePanel, relayFailure } from '../../../../lib/relay';

export async function GET(request: Request) {
  const { refusal } = await refusePanel(request.headers);
  if (refusal) return refusal;
  const days = Number(new URL(request.url).searchParams.get('days')) || 35;
  try {
    return Response.json(await loadHistory(Math.min(Math.max(Math.round(days), 1), 400)), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch (error) {
    return relayFailure(error);
  }
}
