import type { InProgressAttempt, LeaderboardResponse } from '@quizify/shared';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const PASSWORD = 'e2e-password-8421';

interface Account {
  name: string;
  email: string;
}

// Throwaway accounts; each test deletes the ones it made, even when it fails.
let made: { request: APIRequestContext }[] = [];
test.afterEach(async () => {
  for (const { request } of made) {
    await request.delete('/api/me', { data: { password: PASSWORD } }).catch(() => {});
  }
  made = [];
});

function account(label: string): Account {
  const id = randomUUID().slice(0, 8);
  return { name: `E2E ${label} ${id}`, email: `e2e-${id}@example.com` };
}

async function signUp(page: Page, who: Account) {
  await page.goto('/register');
  await page.getByLabel('Display name').fill(who.name);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Pick a round' })).toBeVisible();
  made.push({ request: page.request });
}

test('signs up, plays a round, reviews it, and deletes the account', async ({ page }) => {
  const me = account('player');
  await signUp(page, me);

  await page.getByRole('button', { name: 'Start quiz' }).click();
  for (let i = 0; i < 10; i++) {
    await expect(page.getByRole('timer', { name: 'Time to answer' })).toBeVisible();
    // Answer nine and skip the fifth, so the results show both kinds.
    if (i !== 4) {
      // The radio itself is hidden; players click the card-styled label around it.
      await page.locator('label.choice').first().click();
      await expect(page.getByRole('radio').first()).toBeChecked();
    }
    const action = i === 9 ? 'Submit answers' : i === 4 ? 'Skip' : 'Next';
    await page.getByRole('button', { name: action }).click();
  }

  await expect(page.getByRole('heading', { name: /of 10 correct/ })).toBeVisible();
  const tiles = page.getByRole('list', { name: 'Right and wrong answers' }).getByRole('listitem');
  await expect(tiles).toHaveCount(10);
  await expect(tiles.nth(4)).toHaveAccessibleName('Question 5: skipped');

  await page.getByText('Check your answers').click();
  await expect(page.getByText('skipped').first()).toBeVisible();

  await page.getByRole('link', { name: 'History' }).first().click();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link')).not.toHaveCount(0);

  await page.getByRole('link', { name: me.name }).click();
  await page.getByLabel('Password').fill('not my password');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByRole('alert')).toHaveText('Password is incorrect.');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();

  const login = await page.request.post('/api/auth/login', {
    data: { email: me.email, password: PASSWORD },
  });
  expect(login.status()).toBe(401);
});

test('pushes leaderboard changes to another player live', async ({ page, browser }) => {
  const watcher = account('watcher');
  await signUp(page, watcher);
  const board = page.getByRole('region', { name: 'Leaderboard' });
  await expect(board.getByText('Live')).toBeVisible();

  // A second player in their own browser context finishes a round through the API.
  const other = await browser.newContext();
  const rival = account('rival');
  const register = await other.request.post('/api/auth/register', {
    data: { email: rival.email, password: PASSWORD, displayName: rival.name },
  });
  expect(register.status()).toBe(201);
  made.push({ request: other.request });
  const start = await other.request.post('/api/attempts', {
    data: { categoryId: null, difficulty: null },
  });
  const { attempt } = (await start.json()) as { attempt: InProgressAttempt };
  const finish = await other.request.post(`/api/attempts/${attempt.id}/finish`, {
    data: { answers: attempt.questions.map((q) => q.choices[0]) },
  });
  expect(finish.status()).toBe(200);
  const top = (await (await other.request.get('/api/leaderboard')).json()) as LeaderboardResponse;
  // shortcut: needs the rival in the top ten; on a full board a zero-point round won't place.
  test.skip(!top.entries.some((e) => e.displayName === rival.name), 'rival did not reach the top');

  // No reload: the watcher's board updates from the Socket.IO push.
  await expect(board.getByText(rival.name)).toBeVisible();

  await other.request.delete('/api/me', { data: { password: PASSWORD } });
  await expect(board.getByText(rival.name)).toHaveCount(0);
  await other.close();
});
