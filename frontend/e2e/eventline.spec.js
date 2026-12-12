import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fixtures from './fixtures.cjs';

const { admin, events } = fixtures;
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function register(page) {
  const email = `${randomUUID()}@eventline.browser.example.test`;
  await page.goto('/register');
  await page.getByLabel('Name').fill('Browser Customer');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Synthetic customer fixture');
  await button(page, 'Continue').click();
  await expect(page.getByRole('heading', { name: 'Explore events' })).toBeVisible();
  return email;
}

async function openEvent(page, event) {
  await page.getByRole('link', { name: `View event: ${event.name}` }).click();
  await expect(page.getByRole('heading', { name: event.name, exact: true })).toBeVisible();
  return new URL(page.url()).pathname;
}

async function inventory(request, eventPath) {
  const result = await request.get(`/api${eventPath}`);
  expect(result.ok()).toBe(true);
  return (await result.json()).availableSeats;
}

test('discovers and filters events on mobile with keyboard and reduced-motion support', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: events.concert.name })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.locator('.route-content')).toHaveCSS('animation-name', 'none');

  await button(page, 'Conference').click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: events.conference.name })).toBeVisible();
  await page.getByText('Dates and price', { exact: true }).click();
  await page.getByLabel('Max price (₹)').fill('10');
  await button(page, 'Search').click();
  await expect(page.getByRole('heading', { name: 'No events match your search' })).toBeVisible();
  await button(page, 'Clear filters').click();
  await expect(page.getByRole('heading', { name: events.sports.name })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('registers, books two tickets, and cancels the reservation', async ({ page, request }) => {
  await register(page);
  const eventPath = await openEvent(page, events.concert);
  const available = await inventory(request, eventPath);
  await page.getByRole('spinbutton', { name: 'Tickets' }).fill('-1');
  await expect(page.locator('.booking-total')).toHaveText('Total—');
  await expect(button(page, 'Confirm booking')).toBeDisabled();
  await page.getByRole('spinbutton', { name: 'Tickets' }).fill('2');
  await expect(page.locator('.booking-total')).toContainText('998.00');
  await button(page, 'Confirm booking').click();
  await expect(page.getByText('Booking confirmed', { exact: true })).toBeVisible();
  expect(await inventory(request, eventPath)).toBe(available - 2);

  await page.getByRole('link', { name: 'My bookings' }).click();
  const booking = page.getByRole('article').filter({ hasText: events.concert.name });
  await expect(booking.getByText('2 tickets', { exact: true })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await booking.getByRole('button', { name: `Cancel booking for ${events.concert.name}` }).click();
  await expect(booking.getByText('cancelled', { exact: true })).toBeVisible();
  expect(await inventory(request, eventPath)).toBe(available);
});

test('rejects incorrect credentials, signs in, and reserves a free event', async ({ page, request }) => {
  const email = await register(page);
  await button(page, 'Sign out').click();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('Incorrect synthetic value');
  await button(page, 'Continue').click();
  await expect(page.getByText('Invalid credentials', { exact: true })).toBeVisible();
  await page.getByLabel('Password').fill('Synthetic customer fixture');
  await button(page, 'Continue').click();
  await expect(page.getByRole('link', { name: 'My bookings' })).toBeVisible();
  const eventPath = await openEvent(page, events.free);
  const available = await inventory(request, eventPath);
  await button(page, 'Confirm booking').click();
  await expect(page.getByText('Booking confirmed', { exact: true })).toBeVisible();
  expect(await inventory(request, eventPath)).toBe(available - 1);
  await page.getByRole('link', { name: 'My bookings' }).click();
  const booking = page.getByRole('article').filter({ hasText: events.free.name });
  await expect(booking).toContainText('₹0.00');
  page.once('dialog', (dialog) => dialog.accept());
  await booking.getByRole('button', { name: `Cancel booking for ${events.free.name}` }).click();
  await expect(booking.getByText('cancelled', { exact: true })).toBeVisible();
  expect(await inventory(request, eventPath)).toBe(available);
});

test('retries a committed booking after a lost response without reserving twice', async ({ page, request }) => {
  await register(page);
  const eventPath = await openEvent(page, events.sports);
  const available = await inventory(request, eventPath);
  const keys = [];
  const statuses = [];
  await page.route('**/api/events/*/book', async (route) => {
    keys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    statuses.push(response.status());
    if (statuses.length === 1) await route.abort('failed');
    else await route.fulfill({ response });
  });

  await button(page, 'Confirm booking').click();
  await expect(page.getByText('Could not reach Eventline. Check your connection and try again.')).toBeVisible();
  await button(page, 'Confirm booking').click();
  await expect(page.getByText('Booking confirmed', { exact: true })).toBeVisible();
  expect(statuses).toEqual([201, 200]);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(await inventory(request, eventPath)).toBe(available - 1);

  await page.getByRole('link', { name: 'My bookings' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: `Cancel booking for ${events.sports.name}` }).click();
  await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
});

test('restores a tab session and redirects after a protected request returns 401', async ({ page }) => {
  await page.goto('/bookings');
  await expect(page).toHaveURL(/\/login$/);
  await register(page);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin access required.' })).toBeVisible();
  await page.goto('/bookings');
  await expect(page.getByRole('heading', { name: 'No bookings yet' })).toBeVisible();
  await page.route('**/api/bookings/me', (route) => route.fulfill({ status: 401, json: { message: 'Authentication required' } }));
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Your session expired. Sign in again.')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('eventline.session'))).toBeNull();
});

test('signs in as administrator and creates, edits, expands, and deletes an event', async ({ page }) => {
  await page.goto('/admin');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await button(page, 'Continue').click();
  await expect(page.getByRole('heading', { name: 'Admin dashboard' })).toBeVisible();

  const suffix = randomUUID().slice(0, 8);
  const name = `Browser admin event ${suffix}`;
  await page.getByLabel('code', { exact: true }).fill(`E2E-${suffix}`);
  await page.getByLabel('name', { exact: true }).fill(name);
  await page.getByLabel('venue', { exact: true }).fill('Local Test Venue');
  await page.getByLabel('Date').fill(new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 16));
  await page.getByLabel('Price (₹)').fill('25.00');
  await page.getByLabel('Total seats').fill('10');
  await button(page, 'Create event').click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();

  await button(page, `Edit ${name}`).click();
  const updatedName = `${name} updated`;
  await page.getByLabel('name', { exact: true }).fill(updatedName);
  await button(page, 'Save changes').click();
  await expect(page.getByRole('heading', { name: updatedName })).toBeVisible();
  await page.getByLabel(`Seats to add for ${updatedName}`).fill('2');
  await button(page, `Add seats for ${updatedName}`).click();
  await expect(page.getByRole('article').filter({ hasText: updatedName })).toContainText('12/12 seats');

  page.once('dialog', (dialog) => dialog.accept());
  await button(page, `Delete ${updatedName}`).click();
  await expect(page.getByText('Event deleted', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: updatedName })).toHaveCount(0);
});

test('protects a sold-out event against customer writes and admin inventory conflicts', async ({ page, request, browser }) => {
  await register(page);
  const eventPath = await openEvent(page, events.conference);
  const customerToken = await page.evaluate(() => JSON.parse(sessionStorage.getItem('eventline.session')).token);
  const customer = { Authorization: `Bearer ${customerToken}` };
  const listing = await request.get(`/api${eventPath}`);
  const event = await listing.json();
  expect((await request.delete(`/api${eventPath}`, { headers: customer })).status()).toBe(403);
  await page.getByRole('spinbutton', { name: 'Tickets' }).fill(String(event.availableSeats));
  await button(page, 'Confirm booking').click();
  await expect(page.getByText('Booking confirmed', { exact: true })).toBeVisible();
  await expect(page.getByText('Sold out', { exact: true })).toBeVisible();
  await expect(button(page, 'Confirm booking')).toBeDisabled();
  expect(await inventory(request, eventPath)).toBe(0);

  const adminPage = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await adminPage.goto('/admin');
    await adminPage.getByLabel('Email').fill(admin.email);
    await adminPage.getByLabel('Password').fill(admin.password);
    await button(adminPage, 'Continue').click();
    await expect(adminPage.getByRole('link', { name: 'Admin', exact: true })).toBeVisible();
    await button(adminPage, `Edit ${events.conference.name}`).click();
    await adminPage.getByLabel('Total seats').fill(String(event.totalSeats - 1));
    await button(adminPage, 'Save changes').click();
    await expect(adminPage.getByText('Update conflicts with existing bookings')).toBeVisible();
    adminPage.once('dialog', (dialog) => dialog.accept());
    await button(adminPage, `Delete ${events.conference.name}`).click();
    await expect(adminPage.getByText('Confirmed bookings exist')).toBeVisible();
    expect(await inventory(request, eventPath)).toBe(0);
  } finally {
    await adminPage.close();
  }
  await page.getByRole('link', { name: 'My bookings' }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await button(page, `Cancel booking for ${events.conference.name}`).click();
  await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
  expect(await inventory(request, eventPath)).toBe(event.totalSeats);
});

test('recovers an interrupted event search and has no detected accessibility violations', async ({ page }) => {
  await page.route('**/api/events?page=1', (route) => route.abort('failed'), { times: 1 });
  await page.goto('/');
  await expect(page.getByText('Could not reach Eventline. Check your connection and try again.')).toBeVisible();
  await button(page, 'Try again').click();
  await expect(page.getByRole('heading', { name: events.concert.name })).toBeVisible();

  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(result.violations).toEqual([]);
});
