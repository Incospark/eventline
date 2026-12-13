const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const bcrypt = require('bcryptjs');
const { connectTestDB, closeTestDB } = require('../tests/setup');
const { User } = require('../src/models');
const catalog = require('./demo-events.json');

const run = promisify(execFile);
const password = randomBytes(24).toString('hex');
const admin = 'population-admin@example.test';
const customer = 'population-customer@example.test';
const script = path.join(__dirname, 'populate-demo-events.ps1');
const frontend = path.resolve(__dirname, '../../frontend');

async function runImporter(origin, mode, account = '') {
  // Stub the interactive host input in this child only. Credentials are synthetic fixtures.
  const command = [
    'function Read-Host {',
    '  param([string] $Prompt, [switch] $AsSecureString)',
    '  if ($Prompt -like "Type the exact target*") { return $env:IMPORT_FIXTURE_CONFIRMATION }',
    '  if (-not $env:IMPORT_FIXTURE_EMAIL) { throw "Unexpected credential prompt" }',
    '  if ($AsSecureString) { return (ConvertTo-SecureString $env:IMPORT_FIXTURE_PASSWORD -AsPlainText -Force) }',
    '  return $env:IMPORT_FIXTURE_EMAIL',
    '}',
    'try {',
    '  & $env:IMPORT_FIXTURE_SCRIPT -LocalOrigin $env:IMPORT_FIXTURE_ORIGIN -VerifyOnly:($env:IMPORT_FIXTURE_MODE -eq "verify")',
    '  exit 0',
    '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }',
  ].join('\n');
  const options = {
    timeout: 30000,
    windowsHide: true,
    env: {
      ...process.env,
      IMPORT_FIXTURE_CONFIRMATION: mode === 'confirm' ? origin : 'declined',
      IMPORT_FIXTURE_EMAIL: account,
      IMPORT_FIXTURE_ORIGIN: origin,
      IMPORT_FIXTURE_PASSWORD: password,
      IMPORT_FIXTURE_SCRIPT: script,
      IMPORT_FIXTURE_MODE: mode,
    },
  };
  try {
    const { stdout, stderr } = await run(process.env.EVENTLINE_TEST_POWERSHELL || 'pwsh',
      ['-NoProfile', '-NonInteractive', '-Command', command], options);
    return { status: 0, output: stdout + stderr };
  } catch (error) {
    if (typeof error.code !== 'number') throw error;
    return { status: error.code, output: String(error.stdout) + error.stderr };
  }
}

test('imports the demo through an isolated API, verifies it, and safely handles repeats', async () => {
  const { chromium } = require(path.join(frontend, 'node_modules/@playwright/test'));
  let server;
  let browser;
  try {
    await connectTestDB();
    const hash = await bcrypt.hash(password, 12);
    await User.create([
      { name: 'Population Admin', email: admin, role: 'admin', password: hash },
      { name: 'Population Customer', email: customer, role: 'user', password: hash },
    ]);
    const { deliverFrontend } = require('../src/delivery');
    server = deliverFrontend(path.join(frontend, 'dist')).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    const list = async () => (await fetch(origin + '/api/events?limit=100')).json();

    const refusedTarget = await runImporter('https://example.test', 'confirm');
    assert.equal(refusedTarget.status, 1);
    assert.match(refusedTarget.output, /numeric loopback address/);

    const declined = await runImporter(origin, 'decline');
    assert.equal(declined.status, 0);
    assert.match(declined.output, /no writes attempted/i);
    const unauthorized = await runImporter(origin, 'confirm', customer);
    assert.equal(unauthorized.status, 1);
    assert.match(unauthorized.output, /not an administrator/);
    assert.equal((await list()).total, 0);

    const first = await runImporter(origin, 'confirm', admin);
    assert.equal(first.status, 0, first.output);
    assert.match(first.output, /Created 12; skipped 0/);
    assert.match(first.output, /Verified 12\/12/);
    const { items, total } = await list();
    assert.equal(total, 12);
    for (const fixture of catalog) {
      const publicEvent = items.find((event) => event.code === fixture.code);
      assert.equal(publicEvent.price, fixture.price);
      assert.equal(publicEvent.availableSeats, fixture.totalSeats);
      assert.ok(new Date(publicEvent.date) > new Date());
    }

    const rerun = await runImporter(origin, 'confirm');
    assert.equal(rerun.status, 0, rerun.output);
    assert.match(rerun.output, /Created 0; skipped 12/);
    assert.deepEqual((await list()).items, items);
    const readOnly = await runImporter(origin, 'verify');
    assert.equal(readOnly.status, 0, readOnly.output);
    assert.match(readOnly.output, /Verified 12\/12/);
    for (const result of [unauthorized, first, rerun, readOnly]) {
      assert.equal(result.output.includes(password), false);
      assert.doesNotMatch(result.output, /eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/);
    }

    const executablePath = process.env.EVENTLINE_BROWSER_EXECUTABLE;
    browser = await chromium.launch(executablePath ? { executablePath } : {});
    const page = await browser.newPage();
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Midnight Frequencies', exact: true }).waitFor();
    for (const [name, image] of [
      ['Old City Photo Walk', 'photowalk'],
      ['Make Your Own Zine', 'workshop'],
    ]) {
      const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
      await card.scrollIntoViewIfNeeded();
      assert.equal(await card.locator('img').getAttribute('src'), `/images/${image}.webp`);
      await card.locator('img').evaluate((element) => element.decode());
      if (image === 'photowalk') await card.getByText('FREE', { exact: true }).waitFor();
    }

    const login = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: admin, password }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const removed = await fetch(origin + '/api/events/' + items[0]._id, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token },
    });
    assert.equal(removed.status, 204);
    const hiddenConflict = await runImporter(origin, 'confirm', admin);
    assert.equal(hiddenConflict.status, 1);
    assert.match(hiddenConflict.output, /API reports a conflict/);
    assert.match(hiddenConflict.output, /Verified 11\/12/);
    assert.equal((await list()).total, 11);
  } finally {
    await browser?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    await closeTestDB();
  }
});
