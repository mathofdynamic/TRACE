import {
  cookieAttributes,
  createSessionCookie,
  isSecurePublicUrl,
  safeAuthNext,
  sessionCookieName,
} from '@trace/auth';
import { accessKey, keyOwner, opensWith } from '../../../../lib/access-key';
import { isTrustedBrowserMutation } from '../../../../lib/browser-origin';
import { persistRequestAuthSession, upsertRequestUser } from '../../../../lib/request-database';

const week = 60 * 60 * 24 * 7;

export async function POST(request: Request) {
  if (!accessKey()) return new Response(null, { status: 404 });
  if (!isTrustedBrowserMutation(request))
    return Response.json({ error: 'cross-origin' }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { key?: unknown; next?: unknown } | null;
  const owner = (await opensWith(body?.key)) ? await keyOwner() : null;
  if (!owner) return Response.json({ error: 'wrong-key' }, { status: 401 });
  const user = await upsertRequestUser(owner);
  const token = await createSessionCookie(user);
  await persistRequestAuthSession(user, token);
  const next = typeof body?.next === 'string' ? safeAuthNext(body.next) : '/app';
  return Response.json(
    { next },
    {
      headers: {
        'cache-control': 'no-store',
        'set-cookie': `${sessionCookieName()}=${token}; ${cookieAttributes(week, isSecurePublicUrl())}`,
      },
    },
  );
}
