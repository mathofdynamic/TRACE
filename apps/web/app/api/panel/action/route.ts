import { panelActionSchema } from '@trace/bridge';
import { isTrustedBrowserMutation } from '../../../../lib/browser-origin';
import { refusePanel, relayFailure, sendAction } from '../../../../lib/relay';

export async function POST(request: Request) {
  const { session, refusal } = await refusePanel(request.headers);
  if (refusal) return refusal;
  if (!isTrustedBrowserMutation(request))
    return Response.json({ error: 'cross-origin' }, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object')
    return Response.json({ ok: false, error: 'invalid' }, { status: 400 });
  // The name always comes from the session, never from the browser.
  const by = (session.user.name || session.user.githubLogin).slice(0, 100);
  const action = panelActionSchema.safeParse({ ...body, by });
  if (!action.success) return Response.json({ ok: false, error: 'invalid' }, { status: 400 });
  try {
    return Response.json(await sendAction(action.data));
  } catch (error) {
    return relayFailure(error);
  }
}
