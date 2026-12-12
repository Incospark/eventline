const { createHash } = require('node:crypto');
const { ipKeyGenerator, rateLimit } = require('express-rate-limit');

const options = {
  windowMs: 5 * 60 * 1000,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts' },
};

const limitRegistration = rateLimit({ ...options, limit: 30, identifier: 'registration' });
const limitLogin = rateLimit({ ...options, limit: 25, identifier: 'login' });
const limitLoginIdentity = rateLimit({
  ...options,
  limit: 8,
  identifier: 'failed-login',
  skipSuccessfulRequests: true,
  keyGenerator(req) {
    const email = req.body?.email;
    const normalized = typeof email === 'string' && email.length <= 200 ? email.trim().toLowerCase() : '';
    const fingerprint = createHash('sha256').update(normalized).digest('hex');
    return `${ipKeyGenerator(req.ip)}:${fingerprint}`;
  },
});

function apiHeaders(req, res, next) {
  res.set({
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.vary('Origin');
  next();
}

module.exports = { apiHeaders, limitLogin, limitLoginIdentity, limitRegistration };
