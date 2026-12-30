import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { d1Schema, isD1Database, schema } from '@trace/db';
import type { TraceD1Database } from '@trace/db';
import { createRequestDatabase, getRequestTraceSession } from '../../../../lib/request-database';
import { SettingsView, type Device } from './view';

export default async function SettingsPage() {
  const session = await getRequestTraceSession(await headers());
  if (!session?.user) redirect('/sign-in?next=/app/settings');
  const { db, client } = await createRequestDatabase();
  let devices: Device[] = [];
  try {
    const rows = isD1Database(db)
      ? await (db as unknown as TraceD1Database)
          .select()
          .from(d1Schema.cliConnections)
          .where(eq(d1Schema.cliConnections.userId, session.user.id))
          .orderBy(d1Schema.cliConnections.createdAt)
      : await db
          .select()
          .from(schema.cliConnections)
          .where(eq(schema.cliConnections.userId, session.user.id))
          .orderBy(schema.cliConnections.createdAt);
    devices = rows
      .filter((row) => !row.revokedAt && (!row.expiresAt || row.expiresAt > new Date()))
      .map((row) => ({ id: row.id, label: row.label, usedAt: row.lastUsedAt?.getTime() ?? null }));
  } finally {
    await client.end();
  }
  return <SettingsView devices={devices} />;
}
