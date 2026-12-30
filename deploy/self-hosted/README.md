# The website and panel on your own server

Needs Node.js 20.9+, PostgreSQL and nginx. The relay stays on Cloudflare: it is the part Telegram talks to.

1. **Build** on your own computer: `pnpm --filter @trace/web build`. To show Persian in IRANSansX, first put its files in `apps/web/public/fonts/licensed/` (see the README there). Upload `apps/web/.next/standalone/`, then `apps/web/.next/static` and `apps/web/public` into the same places inside it.
2. **Database:** one user and one database, then apply `packages/db/drizzle/*.sql` in order.
3. **Settings** in a file only the app's user can read:

   ```text
   NODE_ENV=production
   HOSTNAME=127.0.0.1
   PORT=3050
   DATABASE_URL=postgresql://…
   TRACE_AUTH_SECRET=        # openssl rand -hex 32
   TRACE_ACCESS_KEY=         # openssl rand -hex 32; leave out when GitHub sign-in is set up
   TRACE_PUBLIC_URL=https://…
   TRACE_RELAY_URL=https://…
   TRACE_PANEL_TOKEN=        # the relay's PANEL_TOKEN
   TRACE_PANEL_USERS=        # GitHub logins; the access key signs in the first one
   ```

4. **Start:** `node --env-file=.env apps/web/server.js`, under PM2 or systemd.
5. **nginx:** put `nginx.conf` from here in `/etc/nginx/sites-available/trace` with `ADDRESS`, `PORT` and the paths replaced, link it from `sites-enabled`, and run `nginx -t` before reloading. Always use HTTPS: whoever gets into the panel can give work to agents with full access to your computer.
6. **Certificate without a domain:** Let's Encrypt issues them for an IP address with the `shortlived` profile. They live about six days, so renew automatically, for example with [lego](https://go-acme.github.io/lego/) twice a day.

Open the panel with `https://…/sign-in#key=<access key>`. The part after `#` is never sent to a server.
