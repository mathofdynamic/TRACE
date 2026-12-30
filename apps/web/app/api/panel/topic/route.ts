import { loadTopic, refusePanel, relayFailure } from '../../../../lib/relay';

export async function GET(request: Request) {
  const { refusal } = await refusePanel(request.headers);
  if (refusal) return refusal;
  const query = new URL(request.url).searchParams;
  const chat = Number(query.get('chat'));
  const topic = Number(query.get('topic'));
  if (!Number.isSafeInteger(chat) || !Number.isSafeInteger(topic) || topic < 0)
    return Response.json({ error: 'invalid' }, { status: 400 });
  try {
    return Response.json(await loadTopic(chat, topic), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch (error) {
    return relayFailure(error);
  }
}
