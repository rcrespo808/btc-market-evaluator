import { expect, test } from '@playwright/test';

test('dashboard loads the demo market evaluation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'BTCUSDT' })).toBeVisible();
  await expect(page.getByText('Demo mode')).toBeVisible();
  await expect(page.getByText('Confidence reflects evidence coherence, not guaranteed probability.')).toBeVisible();
});

test('no-trade proposal is explicit', async ({ page }) => {
  await page.goto('/');
  const proposal = page.getByTestId('proposal-panel');
  await expect(proposal).toContainText('No trade');
  await expect(proposal).toContainText('breakout lacks acceptance');
});

test('evidence panel separates supporting and contradictory signals', async ({ page }) => {
  await page.goto('/');
  const evidence = page.getByTestId('evidence-panel');
  await expect(evidence.getByText('Supports')).toBeVisible();
  await expect(evidence.getByText('Contradicts')).toBeVisible();
});

test('history filters change the archive records', async ({ page }) => {
  await page.goto('/history');
  await page.getByLabel('Filter by direction').selectOption('Long');
  await expect(page.getByRole('link', { name: /22 Jul 2026.*Long/i })).toBeVisible();
  await expect(page.locator('.history-row')).toHaveCount(1);
});
