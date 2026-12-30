import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { safeAuthNext } from '@trace/auth';
import { d1Schema, isD1Database, schema } from '@trace/db';
import type { TraceD1Database } from '@trace/db';
import { createRequestDatabase, getRequestTraceSession } from '../../../../lib/request-database';
import { requestLang } from '../../../../lib/request-lang';
import { Focus } from '../../_parts/focus';

export const metadata = { title: 'TRACE CLI', robots: { index: false, follow: false } };

export default async function CliAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { t } = await requestLang();
  const parameters = await searchParams;
  const code = typeof parameters.code === 'string' ? parameters.code.toUpperCase() : '';
  const approved = parameters.approved === '1';
  const session = await getRequestTraceSession(await headers());
  if (!session?.user)
    redirect(`/sign-in?next=${encodeURIComponent(safeAuthNext(`/cli/authorize?code=${code}`))}`);
  const { db, client } = await createRequestDatabase();
  try {
    const organizations = isD1Database(db)
      ? await (db as unknown as TraceD1Database)
          .select({ id: d1Schema.organizations.id, name: d1Schema.organizations.name })
          .from(d1Schema.memberships)
          .innerJoin(
            d1Schema.organizations,
            eq(d1Schema.memberships.organizationId, d1Schema.organizations.id),
          )
          .where(eq(d1Schema.memberships.userId, session.user.id))
      : await db
          .select({ id: schema.organizations.id, name: schema.organizations.name })
          .from(schema.memberships)
          .innerJoin(
            schema.organizations,
            eq(schema.memberships.organizationId, schema.organizations.id),
          )
          .where(eq(schema.memberships.userId, session.user.id));
    if (approved)
      return (
        <Focus>
          <h1 className="h2">{t('ترمینال وصل شد', 'Terminal connected')}</h1>
          <p className="lead">
            {t(
              'به ترمینال برگردید؛ خودش ادامه می‌دهد.',
              'Go back to the terminal; it continues by itself.',
            )}
          </p>
          <a className="btn plain" href="/app/settings">
            {t('دستگاه‌های وصل‌شده', 'Connected devices')}
          </a>
        </Focus>
      );
    return (
      <Focus>
        <h1 className="h2">{t('این ترمینال را وصل کنم؟', 'Connect this terminal?')}</h1>
        <p className="lead">
          {t(
            'کد باید همانی باشد که در ترمینال می‌بینید. کد پروژه فرستاده نمی‌شود.',
            'The code must match the one in your terminal. No source code is sent.',
          )}
        </p>
        {parameters.error ? (
          <p className="alert" role="alert">
            {t(
              'این کد درست نیست یا زمانش گذشته. دوباره trace login بزنید.',
              'That code is wrong or has expired. Run trace login again.',
            )}
          </p>
        ) : null}
        <form action="/api/cli/device/confirm" method="post">
          <label className="field">
            {t('کد دستگاه', 'Device code')}
            <input
              name="code"
              defaultValue={code}
              required
              maxLength={20}
              autoComplete="one-time-code"
              dir="ltr"
            />
          </label>
          <label className="field">
            {t('فضای کار', 'Workspace')}
            <select name="organizationId" required defaultValue={organizations[0]?.id}>
              {organizations.map((organization) => (
                <option key={organization.id} value={organization.id}>
                  {organization.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn primary" type="submit" disabled={!organizations.length}>
            {t('وصل کن', 'Connect')}
          </button>
        </form>
      </Focus>
    );
  } finally {
    await client.end();
  }
}
