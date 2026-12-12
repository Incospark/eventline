if (process.env.NODE_ENV !== 'production') require('dotenv').config();
const path = require('node:path');
const mongoose = require('mongoose');
const { verifyDatabaseTarget } = require('./database-target');

async function start() {
  const { JWT_SECRET: secret, MONGODB_URI: uri } = process.env;
  const port = Number(process.env.PORT || 5000);
  const host = process.env.HOST || '127.0.0.1';
  if (!secret || secret.length < 32 || !uri) {
    console.error('Configure MongoDB and JWT_SECRET (32+ characters)');
    process.exitCode = 1;
    return;
  }

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('Configure PORT as a valid TCP port number');
    process.exitCode = 1;
    return;
  }

  try {
    if (process.env.NODE_ENV === 'production') {
      verifyDatabaseTarget(uri, process.env.EVENTLINE_DATABASE_NAME);
    }
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    await Promise.all(Object.values(require('./models')).map((model) => model.init()));
    const app = process.env.SERVE_FRONTEND === '1'
      ? require('./delivery').deliverFrontend(path.resolve(__dirname, '../../frontend/dist'))
      : require('./app');
    const server = await new Promise((resolve, reject) => {
      const server = app.listen(port, host);
      server.once('error', reject);
      server.once('listening', () => {
        server.off('error', reject);
        resolve(server);
      });
    });
    let shuttingDown = false;
    const shutdown = () => {
      if (shuttingDown) return;
      shuttingDown = true;
      const stopConnections = setTimeout(() => server.closeAllConnections(), 10000);
      stopConnections.unref();
      server.close(() => {
        clearTimeout(stopConnections);
        mongoose.disconnect().catch(() => {
          console.error('API shutdown cleanup failed');
          process.exitCode = 1;
        });
      });
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    console.log(`API ready on port ${server.address().port}`);
  } catch {
    console.error('API startup failed. Check the database and server configuration.');
    process.exitCode = 1;
    await mongoose.disconnect();
  }
}

start().catch(() => {
  console.error('API startup cleanup failed');
  process.exitCode = 1;
});
