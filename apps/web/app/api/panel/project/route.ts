import { loadProject, refusePanel, relayFailure } from '../../../../lib/relay';

export async function GET(request: Request) {
  const { refusal } = await refusePanel(request.headers);
  if (refusal) return refusal;
  const name = new URL(request.url).searchParams.get('name') ?? '';
  if (!/^[\w.-]{1,80}$/.test(name)) return Response.json({ error: 'invalid' }, { status: 400 });
  try {
    return Response.json(await loadProject(name), { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    return relayFailure(error);
  }
}
