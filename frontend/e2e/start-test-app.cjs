const http = require('node:http');
const path = require('node:path');
const { createRequire } = require('node:module');
const { connectTestDB, closeTestDB } = require('../../backend/tests/setup');
const { User, Event } = require('../../backend/src/models');
const { admin, events } = require('./fixtures.cjs');
const backendRequire = createRequire(path.resolve(__dirname, '../../backend/package.json'));

let api;
let web;
let stopping;

function stop() {
  stopping ??= (async () => {
    api?.closeAllConnections();
    await Promise.all([api && new Promise((resolve) => api.close(resolve)), web?.close()]);
    await closeTestDB();
  })();
  return stopping;
}

async function start() {
  const port = Number(process.env.EVENTLINE_E2E_PORT);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('Invalid test port');
  await connectTestDB();
  process.env.CLIENT_ORIGIN = `http://127.0.0.1:${port}`;
  process.env.VITE_API_URL = '/api';

  const bcrypt = backendRequire('bcryptjs');
  await User.create({
    name: 'Browser Test Admin', email: admin.email, role: 'admin', password: await bcrypt.hash(admin.password, 12),
  });
  await Event.insertMany(Object.values(events).map((event, index) => ({
    ...event, code: `BROWSER-${index}`, date: new Date(Date.now() + (index + 1) * 86_400_000),
    availableSeats: 8, totalSeats: 8,
  })));

  const root = path.resolve(__dirname, '..');
  if (process.env.EVENTLINE_E2E_PRODUCTION === '1') {
    const { deliverFrontend } = require('../../backend/src/delivery');
    api = http.createServer(deliverFrontend(path.join(root, 'dist')));
    await new Promise((resolve, reject) => {
      api.once('error', reject);
      api.listen(port, '127.0.0.1', resolve);
    });
    return;
  }

  api = http.createServer(require('../../backend/src/app'));
  await new Promise((resolve, reject) => {
    api.once('error', reject);
    api.listen(0, '127.0.0.1', resolve);
  });
  const { createServer } = await import('vite');
  web = await createServer({
    root,
    envDir: false,
    server: {
      host: '127.0.0.1', port, strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${api.address().port}` },
    },
  });
  await web.listen();
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => stop().catch(() => { process.exitCode = 1; }));
}
start().catch(async (error) => {
  console.error('Isolated browser test server could not start:', error.name);
  process.exitCode = 1;
  await stop();
});
