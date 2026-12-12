const path = require('node:path');
const { accessSync } = require('node:fs');
const express = require('express');
const api = require('./app');

function deliverFrontend(directory) {
  const entry = path.join(directory, 'index.html');
  accessSync(entry);
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (/^\/api(?:\/|$)/i.test(req.path)) return api(req, res);

    res.set({
      'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    next();
  });

  app.use(express.static(directory, {
    index: false,
    setHeaders(res, file) {
      const relative = path.relative(directory, file);
      const hashed = relative.startsWith(`assets${path.sep}`);
      res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));

  app.get('*', (req, res) => {
    if (path.extname(req.path) || !req.accepts('html')) return res.sendStatus(404);
    res.set('Cache-Control', 'no-cache').sendFile(entry);
  });

  return app;
}

module.exports = { deliverFrontend };
