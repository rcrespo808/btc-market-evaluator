import { expect, test } from '@playwright/test';

test('dashboard loads the demo market evaluation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'BTCUSDT' })).toBeVisible();
  await expect(page.getByText('Demo', { exact: true })).toBeVisible();
  await expect(page.getByText('Confidence reflects evidence coherence, not guaranteed probability.')).toBeVisible();
});

test('market conclusion widget surfaces the dominant read', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Market conclusion')).toBeVisible();
  await expect(page.getByText('Main risk')).toBeVisible();
  await expect(page.getByText('Confidence', { exact: true })).toBeVisible();
});

test('signal cards render five dimensions with expandable evidence', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Leverage Pressure')).toBeVisible();
  await expect(page.locator('.dimension-card').filter({ hasText: 'Liquidations' })).toBeVisible();
  const firstDetails = page.locator('.dimension-card details').first();
  await firstDetails.locator('summary').click();
  await expect(firstDetails.getByText('Supports')).toBeVisible();
});

test('no-trade proposal is explicit inside the decision framework', async ({ page }) => {
  await page.goto('/');
  const proposal = page.getByTestId('proposal-panel');
  await expect(proposal).toContainText('No trade');
  await expect(proposal).toContainText('breakout lacks acceptance');
});

test('evidence panel separates supporting and contradictory signals once expanded', async ({ page }) => {
  await page.goto('/');
  await page.getByText('View supports / contradicts').click();
  const evidence = page.getByTestId('evidence-panel');
  await expect(evidence.getByText('Supports')).toBeVisible();
  await expect(evidence.getByText('Contradicts')).toBeVisible();
});

test('data health widget reports collector status', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Data health')).toBeVisible();
});

test('primary navigation links to all v0.2 sections', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'History' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Trades/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Notifications/ })).toBeVisible();
  await expect(page.locator('.topbar nav').getByRole('link', { name: 'System' })).toBeVisible();
});

test('history page uses the live API shape (no embedded mocks)', async ({ page }) => {
  await page.goto('/history');
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'System proposals' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Your trades/ })).toBeVisible();
  // No backend is running during this e2e run, so the page must show a graceful
  // loading/error state rather than falling back to hardcoded mock records.
  await expect(page.getByText(/Loading proposal history|Unable to load proposal history/)).toBeVisible();
});

test('protected routes redirect to login in demo mode, then allow demo sign-in', async ({ page }) => {
  await page.goto('/trades');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText('Continue with demo account')).toBeVisible();
  await page.getByRole('button', { name: 'Continue with demo account' }).click();
  await expect(page).toHaveURL(/\/trades/);
  await expect(page.getByRole('heading', { name: 'Your trades' })).toBeVisible();
});
