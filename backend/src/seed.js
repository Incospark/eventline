const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { User } = require('./models');
const { verifyDatabaseTarget } = require('./database-target');

async function seedAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, MONGODB_URI } = process.env;
  if (
    !ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 ||
    Buffer.byteLength(ADMIN_PASSWORD) > 72 || !MONGODB_URI
  ) {
    console.error('Configure MongoDB and admin credentials. Use a password of at least 12 characters and at most 72 bytes.');
    process.exitCode = 1;
    return;
  }

  try {
    verifyDatabaseTarget(MONGODB_URI, process.env.EVENTLINE_DATABASE_NAME);
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    await User.init();
    const email = ADMIN_EMAIL.trim().toLowerCase();
    if (await User.exists({ email })) {
      console.error('Account already exists');
      process.exitCode = 1;
      return;
    }

    const password = await bcrypt.hash(ADMIN_PASSWORD, 12);
    await User.create({ name: 'Administrator', email, password, role: 'admin' });
    console.log('Admin created');
  } catch {
    console.error('Admin creation failed. Check the database and admin configuration.');
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin().catch(() => {
  console.error('Admin setup cleanup failed');
  process.exitCode = 1;
});
