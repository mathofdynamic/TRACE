import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createSessionCookie, sessionCookieName } from '@trace/auth';
import { Client } from 'pg';
import { e2eAuthSecret } from './auth-secret';

const databaseUrl =
  process.env.TRACE_E2E_DATABASE_URL ?? 'postgresql://trace:change-me@127.0.0.1:3002/trace_dev';
const baseUrl = process.env.TRACE_E2E_BASE_URL ?? 'http://127.0.0.1:3001';
const relay = 'http://127.0.0.1:3005';
process.env.TRACE_AUTH_SECRET ??= e2eAuthSecret;

const chat = { id: -100, type: 'supergroup', title: 'Shop team', is_forum: true };
let update = 1;
const call = async (path: string, body: unknown = {}) => {
  const response = await fetch(`${relay}/test/${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  expect(response.ok).toBe(true);
};
const write = (text: string) => {
  update += 1;
  return call('telegram', {
    update_id: update,
    message: { message_id: update, chat, from: { id: 7, first_name: 'Sara' }, text },
  });
};
const runner = (message: object) => call('runner', message);
const result = (taskId: number, outcome: object) =>
  runner({ type: 'result', taskId, outcome: { status: 'done', message: 'Done', ...outcome } });

async function signIn(page: Page, githubLogin = 'trace-e2e-owner', lang = 'en') {
  const user = {
    id: randomUUID(),
    name: 'Owner',
    email: `${randomUUID()}@example.com`,
    githubLogin,
    image: null,
  };
  const token = await createSessionCookie(user);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('INSERT INTO users (id, email, name) VALUES ($1, $2, $3)', [
      user.id,
      user.email,
      user.name,
    ]);
    await client.query(
      "INSERT INTO sessions (user_id, token, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 day')",
      [user.id, token],
    );
  } finally {
    await client.end();
  }
  await page.context().addCookies([
    { name: sessionCookieName(), value: token, url: baseUrl },
    { name: 'trace_lang', value: lang, url: baseUrl },
  ]);
}

/** A connected server and group, the way a team has them after setup. */
async function connect(page: Page) {
  await runner({
    type: 'hello',
    protocol: 1,
    name: 'home-server',
    projects: ['shop'],
    candidates: ['blog'],
  });
  await page.goto('/app/groups?connect=1');
  await page.getByRole('button', { name: 'Get a code' }).click();
  const code = (await page.locator('.code').innerText()).trim();
  await write(code);
  await expect(page.getByText('“Shop team” is connected')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
}

const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
    `${page.url()} must not scroll sideways`,
  ).toBeLessThanOrEqual(0);

test.beforeEach(() => call('reset'));

test.describe('website', () => {
  for (const [lang, dir, title] of [
    ['fa', 'rtl', 'تیم در تلگرام می‌نویسد'],
    ['en', 'ltr', 'Your team writes in Telegram'],
  ] as const)
    test(`has its own address and direction in ${lang}`, async ({ page }) => {
      await page.goto(`/${lang}`);
      await expect(page.locator('html')).toHaveAttribute('dir', dir);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(title);
      await noSidewaysScroll(page);
    });

  test('works on a phone, with a menu', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of ['/en', '/en/how-it-works', '/en/security', '/en/docs', '/sign-in']) {
      await page.goto(path);
      await noSidewaysScroll(page);
    }
    await page.goto('/en');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.locator('.menu').getByRole('link', { name: 'Security' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('What goes where');
  });

  test('lets the visitor answer the risky task and stretch an outage', async ({ page }) => {
    await page.goto('/en');
    const gate = page.locator('.gate.risky');
    await gate.scrollIntoViewIfNeeded();
    await gate.getByRole('button', { name: 'Confirm and ship' }).click();
    await expect(gate.getByText('Confirmed and shipped.')).toBeVisible();
    const slider = page.getByRole('slider');
    await slider.press('End');
    await expect(page.getByText('After a week the task is closed')).toBeVisible();
  });

  test('remembers the chosen theme', async ({ page }) => {
    await page.goto('/en');
    await page.locator('footer').getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.goto('/en/docs');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('answers an unknown address with 404', async ({ page }) => {
    expect((await page.goto('/en/nothing-here'))?.status()).toBe(404);
  });
});

test.describe('who gets in', () => {
  test('a visitor signs in first and returns to the page they wanted', async ({ request }) => {
    const response = await request.get('/app/reports?day=2026-12-30', { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toContain(
      `/sign-in?next=${encodeURIComponent('/app/reports?day=2026-12-30')}`,
    );
    expect((await request.get('/api/panel/state')).status()).toBe(401);
  });

  test('a private link opens the panel and leaves no key in the address', async ({ page }) => {
    await page.goto('/sign-in?next=%2Fapp%2Fgroups#key=wrong');
    await expect(page.getByRole('alert').filter({ hasText: /\S/ }).first()).toBeVisible();
    expect(page.url()).not.toContain('wrong');
    await page.goto('about:blank');
    await page.goto('/sign-in?next=%2Fapp%2Fgroups#key=e2e-access-key-e2e-access-key-e2e');
    await expect(page).toHaveURL(/\/app\/groups$/);
    expect((await page.request.get('/api/panel/state')).status()).toBe(200);
  });

  test('an account that was not named sees nothing', async ({ page }) => {
    await signIn(page, 'somebody-else');
    await page.goto('/app');
    await expect(page.getByText('This account can’t open the panel')).toBeVisible();
    expect((await page.request.get('/api/panel/state')).status()).toBe(403);
  });

  test('another website cannot press buttons', async ({ page }) => {
    await signIn(page);
    const response = await page.request.post('/api/panel/action', {
      headers: { origin: 'https://evil.example' },
      data: { type: 'pair', project: 'shop' },
    });
    expect(response.status()).toBe(403);
  });
});

test.describe('panel', () => {
  test('guides from nothing to a connected group', async ({ page }) => {
    await signIn(page);
    await page.goto('/app');
    await expect(page.getByText('Three steps to the first task')).toBeVisible();
    await connect(page);
    await expect(page.getByRole('heading', { name: 'Shop team' })).toBeVisible();
  });

  test('follows a request from Telegram to a confirmed release', async ({ page }) => {
    await signIn(page);
    await connect(page);
    await write('Change the monthly price to 29');
    await page.goto('/app');
    await expect(page.getByRole('link', { name: /Change the monthly price/ })).toBeVisible();
    await runner({ type: 'started', taskId: 1, threadId: 't', link: 'https://t3.example/t' });
    await result(1, {
      status: 'confirm',
      title: 'Monthly price',
      message: 'The price is 29 everywhere.',
      reasons: ['Changes payments'],
    });
    // Without a reload: the page notices by itself.
    await expect(page.getByText('Changes payments')).toBeVisible({ timeout: 12_000 });
    await page.getByRole('button', { name: 'Confirm and ship' }).click();
    await expect(page.getByText('Confirmed, shipping now')).toBeVisible();
    await result(2, { message: 'It is live.', shipped: true });
    await page.goto('/app/tasks');
    await page.getByRole('link', { name: /Monthly price/ }).click();
    await expect(page.getByText('It is live.')).toBeVisible();
    await expect(page.getByText('confirmed shipping')).toBeVisible();
    await page.goto('/app/reports');
    await expect(page.getByRole('link', { name: 'Monthly price' }).first()).toBeVisible();
    await expect(page.getByText('Confirmed by Owner')).toBeVisible();
  });

  test('shows a manager how a project stands, and counts only what a person confirmed', async ({
    page,
  }) => {
    await signIn(page);
    await connect(page);
    const note = { at: Date.now(), why: null, closedAt: null, closedBy: null, state: 'active' };
    await call('memory', {
      version: 1,
      project: 'shop',
      updatedAt: Date.now(),
      about: 'A shop for lamps',
      health: { state: 'at_risk', why: 'Payments fail on phones', at: Date.now() },
      work: [
        {
          id: 'w1',
          at: Date.now(),
          title: 'New checkout',
          request: 'Make paying easier',
          why: 'Many people gave up',
          result: 'One page instead of four',
          status: 'done',
          live: true,
          checked: 'Bought a lamp',
          telegram: true,
          commits: 3,
        },
      ],
      decisions: [
        {
          ...note,
          id: 'd1',
          text: 'Cards only',
          why: 'Cash costs too much',
          proof: { quote: 'let us take cards only', found: true },
          person: false,
        },
      ],
      risks: [],
      open: [{ ...note, id: 'o1', text: 'Sign the bank contract', proof: null, person: true }],
      suggestion: {
        text: 'People buy lamps online',
        results: [
          { id: 's1', text: 'A card works', state: 'ready', proof: 'Tested', by: null, at: null },
          { id: 's2', text: 'Refunds work', state: 'open', proof: null, by: null, at: null },
        ],
        suggested: true,
        by: null,
        at: Date.now(),
      },
      reached: [],
    });
    await page.goto('/app');
    await expect(page.getByRole('button', { name: /1\s*at risk/ })).toBeVisible();
    await expect(page.getByText('Sign the bank contract')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search everything' }).fill('cards');
    await page.getByRole('option', { name: /Cards only/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('shop');
    await noSidewaysScroll(page);
    await page.getByRole('button', { name: 'Cards only' }).click();
    await expect(page.getByText('let us take cards only')).toBeVisible();
    await page.getByRole('button', { name: /What is left/ }).click();
    await page.getByRole('button', { name: 'It’s done' }).click();
    await expect(page.getByText('Nothing unfinished is recorded')).toBeVisible();

    await page.getByRole('button', { name: 'Change it' }).click();
    await page.getByRole('button', { name: 'Remove result 2' }).click();
    await page.getByRole('button', { name: 'Another result' }).click();
    await page.getByRole('textbox', { name: 'Result 2' }).fill('Lamps arrive within a week');
    await page.getByRole('dialog').getByRole('button', { name: 'Accept goal' }).click();
    await expect(page.getByRole('img', { name: '0 of 2 results confirmed' })).toBeVisible();
    await page.getByRole('button', { name: 'Reached' }).click();
    await expect(page.getByRole('img', { name: '1 of 2 results confirmed' })).toBeVisible();
    await expect(page.getByText('Confirmed by Owner')).toBeVisible();
    await page.goto('/app');
    await expect(page.getByRole('img', { name: '1 of 2 results confirmed' })).toBeVisible();
  });

  test('shows pictures of the result and stops running work', async ({ page }) => {
    await signIn(page);
    await connect(page);
    await write('Make the header blue');
    await runner({ type: 'started', taskId: 1, threadId: 't' });
    await call('shot', { taskId: 1, place: 0 });
    await result(1, { message: 'It is blue.', images: [{ caption: 'On a phone' }] });
    await page.goto('/app/tasks');
    await page.getByRole('link', { name: /Make the header blue/ }).click();
    const picture = page.getByRole('img', { name: 'On a phone' });
    await expect(picture).toBeVisible();
    expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    await page.getByRole('button', { name: 'Enlarge: On a phone' }).click();
    await expect(page.getByRole('dialog', { name: 'On a phone' })).toBeVisible();
    await page.keyboard.press('Escape');

    await write('Rewrite everything');
    await runner({ type: 'started', taskId: 2, threadId: 't2' });
    await page.goto('/app/tasks');
    await page.getByRole('link', { name: /Rewrite everything/ }).click();
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('Asked it to stop')).toBeVisible();
    await result(2, { status: 'stopped', message: '' });
    await expect(page.getByText('Stopped. Nothing was released')).toBeVisible({ timeout: 12_000 });
  });

  test('sends a request and finds it again', async ({ page }) => {
    await signIn(page);
    await connect(page);
    await page.getByRole('button', { name: 'New request' }).click();
    await page.getByLabel('What should be done?').fill('Make the logo bigger');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByRole('link', { name: /Make the logo bigger/ })).toBeVisible();
    await page.getByRole('searchbox').fill('nothing like this');
    await expect(page.getByText('Nothing found')).toBeVisible();
    await page.getByRole('searchbox').fill('LOGO');
    await expect(page.getByRole('link', { name: /Make the logo bigger/ })).toBeVisible();
  });

  test('switches on a project and changes the report time with the keyboard', async ({ page }) => {
    await signIn(page);
    await connect(page);
    await page.goto('/app/projects');
    await page.getByRole('button', { name: 'Switch on' }).click();
    await expect(page.getByText('No other projects on the server')).toBeVisible();
    await page.goto('/app/groups');
    const time = page.getByRole('combobox', { name: 'Report time' });
    await expect(time).toHaveText('21:00');
    await time.press('ArrowDown');
    await time.press('ArrowDown');
    await time.press('Enter');
    await expect(time).toHaveText('21:30');
    await page.getByRole('switch').click();
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });

  test('fits a phone in Persian', async ({ page }) => {
    await signIn(page);
    await connect(page);
    await write('دکمهٔ خرید روی موبایل خیلی کوچک است، لطفاً بزرگش کن');
    await result(1, {
      message: 'دکمه حالا تمام عرض صفحه است.',
      links: ['https://github.com/example/a-very-long-repository-name-for-testing/pull/12345'],
    });
    await page.context().addCookies([{ name: 'trace_lang', value: 'fa', url: baseUrl }]);
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of [
      '',
      '/tasks',
      '/tasks/-100/101',
      '/reports',
      '/groups',
      '/projects',
      '/settings',
    ]) {
      await page.goto(`/app${path}`);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await noSidewaysScroll(page);
    }
  });
});
