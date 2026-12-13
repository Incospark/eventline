import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fixtures from './fixtures.cjs';

const widths = [1920, 1440, 1024, 768, 430, 390, 360, 320];

async function checkReflow(page, label) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 950 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  test.info().annotations.push({ type: 'reflow', description: label });
}

test('loads the bundled fonts and favicon with the site security policy', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: fixtures.events.concert.name })).toBeVisible();
  const fontCount = await page.evaluate(async () => (
    await document.fonts.load('16px "Manrope Variable"', 'Eventline Việt Ω Я Ғ Ł')
  ).length);
  expect(fontCount).toBeGreaterThan(0);
  const favicon = await page.locator('link[rel="icon"]').getAttribute('href');
  const response = await page.request.get(favicon);
  expect(response.ok()).toBeTruthy();
  expect(response.headers()['content-type']).toContain('image/png');
});

test('keeps discovery, detail, account and admin controls within the viewport', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const event = page.getByRole('link', { name: `View event: ${fixtures.events.concert.name}` });
  await expect(event).toBeVisible();
  await page.getByText('Dates and price', { exact: true }).click();
  await checkReflow(page, 'Discovery with advanced filters');
  const eventPath = await event.getAttribute('href');
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  await checkReflow(page, 'Registration');
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await checkReflow(page, 'Sign-in');
  await page.getByLabel('Email').fill(fixtures.admin.email);
  await page.getByLabel('Password').fill(fixtures.admin.password);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toBeVisible();
  await page.goto(eventPath);
  await expect(page.getByRole('spinbutton', { name: 'Tickets' })).toBeVisible();
  await checkReflow(page, 'Ticket controls');
  await page.goto('/bookings');
  await expect(page.getByRole('heading', { name: 'My bookings' })).toBeVisible();
  await checkReflow(page, 'Booking history');
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { name: fixtures.events.concert.name })).toBeVisible();
  await checkReflow(page, 'Admin editor and event actions');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations).toEqual([]);
});
