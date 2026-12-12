require('dotenv').config();
const mongoose = require('mongoose');

async function start() {
  const { JWT_SECRET: secret, MONGODB_URI: uri } = process.env;
  const port = Number(process.env.PORT || 5000);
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
    await mongoose.connect(uri);
    await Promise.all(Object.values(require('./models')).map((model) => model.init()));
    await new Promise((resolve, reject) => {
      const server = require('./app').listen(port);
      server.once('error', reject);
      server.once('listening', () => {
        server.off('error', reject);
        resolve();
      });
    });
    console.log('API ready');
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
