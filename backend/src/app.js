// ============================================================
// 1. IMPORTS
// ============================================================

const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { STATUS_CODES } = require('node:http');
const { createHash } = require('node:crypto');
const swaggerUi = require('swagger-ui-express');
const openapi = require('../openapi.json');

const { User, Event, Booking } = require('./models');

const { HttpError, fail, integer, queryInteger, string, date } = require('./rules');
const { apiHeaders, limitLogin, limitLoginIdentity, limitRegistration } = require('./security');

const isDuplicateKey = (err) => err instanceof mongoose.mongo.MongoServerError && err.code === 11000;
const unusedPasswordHash = bcrypt.hashSync('Eventline login comparison for a missing user', 12);

// ============================================================
// 2. EXPRESS APPLICATION CONFIGURATION
// ============================================================

const app = express();

app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
app.use(apiHeaders);
app.use(cors({
  origin: (origin, callback) => callback(null, origin === clientOrigin),
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
  exposedHeaders: ['Retry-After'],
}));

// ============================================================
// HTTP CONTENT-TYPE VALIDATION
// ============================================================

app.use((req, res, next) => {
  const bodyMethods = ['POST', 'PUT', 'PATCH'];

  const supportsRequestBody = bodyMethods.includes(req.method);

  const hasRequestBody =
    req.headers['transfer-encoding'] !== undefined ||
    Number(req.headers['content-length'] || 0) > 0;

  if (supportsRequestBody && hasRequestBody && !req.is('application/json')) {
    return next(new HttpError(415, 'Content-Type must be application/json'));
  }

  next();
});

// ============================================================
// JSON REQUEST BODY PARSER
// ============================================================

const parseJson = express.json({ limit: '32kb' });

app.use((req, res, next) => {
  parseJson(req, res, (err) => {
    if (err?.type === 'entity.parse.failed') {
      return next(new HttpError(400, 'Malformed JSON request body'));
    }

    if (err?.type === 'entity.too.large') {
      return next(new HttpError(413, 'Request body exceeds the allowed size'));
    }

    if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
      return next(new HttpError(err.status, STATUS_CODES[err.status] || 'Invalid request body'));
    }

    next(err);
  });
});

// ============================================================
// 3. ASYNCHRONOUS ERROR HANDLER
// ============================================================

const requireJsonObject = (req, _res, next) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    fail(400, 'Request body must be a JSON object');
  }
  next();
};

const wrap = (handler) => {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
};

// ============================================================
// 4. AUTHENTICATION MIDDLEWARE
// ============================================================

const auth = wrap(async (req, res, next) => {
  const authorization = req.headers.authorization;

  // Require a valid Bearer authentication header.

  if (typeof authorization !== 'string') {
    fail(401, 'Authentication required');
  }

  const match = authorization.match(/^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);

  if (!match) {
    fail(401, 'Authentication required');
  }

  const accessToken = match[1];

  let token;

  // Verify the token signature, expiration and signing algorithm.

  try {
    token = jwt.verify(accessToken, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
  } catch {
    fail(401, 'Authentication required');
  }

  // Validate the decoded token and its user identifier.

  if (
    !token ||
    typeof token !== 'object' ||
    typeof token.sub !== 'string' ||
    !mongoose.isObjectIdOrHexString(token.sub)
  ) {
    fail(401, 'Authentication required');
  }

  // Require an expiration claim.

  if (!Number.isFinite(token.exp)) {
    fail(401, 'Authentication required');
  }

  // Retrieve the current user and permissions from the database.

  req.user = await User.findById(token.sub);

  if (!req.user) {
    fail(401, 'Unknown user');
  }

  next();
});

// ============================================================
// 5. ADMIN AUTHORIZATION MIDDLEWARE
// ============================================================

const admin = (req, res, next) => {
  if (req.user.role === 'admin') {
    return next();
  }

  return next(new HttpError(403, 'Admin required'));
};

// ============================================================
// 6. MONGODB TRANSACTION HANDLER
// ============================================================

const tx = async (handler) => {
  const session = await mongoose.startSession();

  try {
    return await session.withTransaction(() => handler(session));
  } finally {
    await session.endSession();
  }
};

// ============================================================
// 7. VALIDATION UTILITIES
// ============================================================

const email = (value) => {
  value = string(value).toLowerCase();

  if (!/^\S+@\S+\.\S+$/.test(value)) {
    fail(400, 'Invalid email');
  }

  return value;
};

const password = (value) => {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    fail(400, 'Password must contain at least 8 characters and at most 72 bytes');
  }

  return value;
};

// ============================================================
// 8. JWT SESSION GENERATOR
// ============================================================

const session = (user) => {
  return {
    token: jwt.sign(
      {
        sub: String(user._id),
      },
      process.env.JWT_SECRET,
      {
        algorithm: 'HS256',

        expiresIn: '8h',
      }
    ),

    user: {
      id: user._id,

      name: user.name,

      email: user.email,

      role: user.role,
    },
  };
};

// ============================================================
// 9. HEALTH CHECK API
// ============================================================

app.get('/api/health', (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? 'success' : 'unavailable',

    message: databaseConnected ? 'Eventline API is running' : 'Database is not connected',

    database: databaseConnected ? 'connected' : 'disconnected',
  });
});

// ============================================================
// 10. USER REGISTRATION
// ============================================================

app.post(
  '/api/auth/register',
  limitRegistration,
  requireJsonObject,

  wrap(async (req, res) => {
    const body = req.body;

    const hashedPassword = await bcrypt.hash(password(body.password), 12);

    const user = await User.create({
      name: string(body.name),
      email: email(body.email),
      password: hashedPassword,
    });

    res.status(201).json(session(user));
  })
);

// ============================================================
// 11. USER LOGIN
// ============================================================

app.post(
  '/api/auth/login',
  limitLogin,
  limitLoginIdentity,
  requireJsonObject,

  wrap(async (req, res) => {
    const submittedPassword = req.body.password;
    const user = await User.findOne({
      email: email(req.body.email),
    }).select('+password');

    if (typeof submittedPassword !== 'string') {
      fail(401, 'Invalid credentials');
    }

    const matches = await bcrypt.compare(submittedPassword, user?.password ?? unusedPasswordHash);
    if (!user || !matches) {
      fail(401, 'Invalid credentials');
    }

    res.json(session(user));
  })
);

// ============================================================
// 12. EVENT FIELD VALIDATION
// ============================================================

const fields = (body) => {
  const eventDate = date(body.date);

  if (eventDate <= new Date()) {
    fail(400, 'Event must be in future');
  }

  return {
    code: string(body.code).toUpperCase(),

    name: string(body.name),

    venue: string(body.venue),

    category: string(body.category),

    date: eventDate,

    price: integer(body.price, 0, 100000000),
  };
};

// ============================================================
// 13. CREATE EVENT — ADMIN ONLY
// ============================================================

app.post(
  '/api/events',

  auth,
  admin,
  requireJsonObject,

  wrap(async (req, res) => {
    const totalSeats = integer(req.body.totalSeats, 1, 1000000);

    const event = await Event.create({
      ...fields(req.body),

      totalSeats,

      availableSeats: totalSeats,
    });

    res.status(201).json(event);
  })
);

// ============================================================
// 14. EVENT LISTING AND SEARCH
// ============================================================

const list = wrap(async (req, res) => {
  const query = req.query;

  // ----------------------------------------------------------
  // 14.1 SUPPORTED QUERY PARAMETERS
  // ----------------------------------------------------------

  const supportedParameters = new Set([
    'name',
    'venue',
    'category',
    'from',
    'to',
    'minPrice',
    'maxPrice',
    'page',
    'limit',
  ]);

  for (const [key, value] of Object.entries(query)) {
    if (!supportedParameters.has(key)) {
      fail(400, 'Unsupported query parameter');
    }

    if (typeof value !== 'string') {
      fail(400, 'Invalid query parameter');
    }
  }

  // ----------------------------------------------------------
  // 14.2 BASE EVENT FILTERS
  // ----------------------------------------------------------

  const filters = {
    deleted: false,

    date: {
      $gt: new Date(),
    },
  };

  // ----------------------------------------------------------
  // 14.3 SAFE REGULAR EXPRESSION SEARCH
  // ----------------------------------------------------------

  const escape = (value) => string(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  if (query.name !== undefined) {
    filters.name = {
      $regex: escape(query.name),
      $options: 'i',
    };
  }

  if (query.venue !== undefined) {
    filters.venue = {
      $regex: escape(query.venue),
      $options: 'i',
    };
  }

  // ----------------------------------------------------------
  // 14.4 CATEGORY FILTERING
  // ----------------------------------------------------------

  if (query.category !== undefined) {
    filters.category = string(query.category);
  }

  // ----------------------------------------------------------
  // 14.5 START DATE FILTERING
  // ----------------------------------------------------------

  if (query.from !== undefined) {
    filters.date.$gte = date(query.from);
  }

  // ----------------------------------------------------------
  // 14.6 END DATE FILTERING
  // ----------------------------------------------------------

  if (query.to !== undefined) {
    const endDate = date(query.to);

    // Include the entire selected UTC calendar day.

    if (/^\d{4}-\d{2}-\d{2}$/.test(query.to)) {
      endDate.setUTCHours(23, 59, 59, 999);
    }

    filters.date.$lte = endDate;
  }

  // ----------------------------------------------------------
  // 14.7 DATE RANGE VALIDATION
  // ----------------------------------------------------------

  if (
    filters.date.$gte !== undefined &&
    filters.date.$lte !== undefined &&
    filters.date.$gte > filters.date.$lte
  ) {
    fail(400, 'Start date exceeds end date');
  }

  // ----------------------------------------------------------
  // 14.8 MINIMUM TICKET PRICE
  // ----------------------------------------------------------

  if (query.minPrice !== undefined) {
    filters.price = {
      $gte: queryInteger(query.minPrice, 0, 100000000),
    };
  }

  // ----------------------------------------------------------
  // 14.9 MAXIMUM TICKET PRICE
  // ----------------------------------------------------------

  if (query.maxPrice !== undefined) {
    filters.price = {
      ...filters.price,

      $lte: queryInteger(query.maxPrice, 0, 100000000),
    };
  }

  // ----------------------------------------------------------
  // 14.10 PRICE RANGE VALIDATION
  // ----------------------------------------------------------

  if (
    filters.price?.$gte !== undefined &&
    filters.price?.$lte !== undefined &&
    filters.price.$gte > filters.price.$lte
  ) {
    fail(400, 'Minimum price exceeds maximum price');
  }

  // ----------------------------------------------------------
  // 14.11 STRICT PAGINATION VALIDATION
  // ----------------------------------------------------------

  const page = query.page === undefined ? 1 : queryInteger(query.page, 1, 10000);

  const limit = query.limit === undefined ? 20 : queryInteger(query.limit, 1, 100);

  // ----------------------------------------------------------
  // 14.12 DATABASE QUERY EXECUTION
  // ----------------------------------------------------------

  const [items, total] = await Promise.all([
    Event.find(filters)
      .sort({
        date: 1,
        _id: 1,
      })
      .skip((page - 1) * limit)
      .limit(limit),

    Event.countDocuments(filters),
  ]);

  // ----------------------------------------------------------
  // 14.13 API RESPONSE
  // ----------------------------------------------------------

  res.json({
    items,
    total,
    page,
    limit,
  });
});

// Public event listing endpoint.

app.get('/api/events', list);

// Dedicated event search endpoint.

app.get('/api/events/search', list);

// ============================================================
// 15. GET INDIVIDUAL EVENT
// ============================================================

app.get(
  '/api/events/:id',

  wrap(async (req, res) => {
    const event = await Event.findOne({
      _id: req.params.id,
      deleted: false,
    });

    if (!event) {
      fail(404, 'Event not found');
    }

    res.json(event);
  })
);

// ============================================================
// 16. UPDATE EVENT — ADMIN ONLY
// ============================================================

app.put(
  '/api/events/:id',

  auth,
  admin,
  requireJsonObject,

  wrap(async (req, res) => {
    const result = await tx(async (dbSession) => {
      const event = await Event.findOne({
        _id: req.params.id,
        deleted: false,
      }).session(dbSession);

      if (!event) {
        fail(404, 'Event not found');
      }

      const updatedFields = fields(req.body);

      const bookedSeats = event.totalSeats - event.availableSeats;

      const totalSeats = integer(req.body.totalSeats, 1, 1000000);

      if (totalSeats < bookedSeats || (bookedSeats > 0 && +updatedFields.date !== +event.date)) {
        fail(409, 'Update conflicts with existing bookings');
      }

      Object.assign(event, updatedFields, {
        totalSeats,

        availableSeats: totalSeats - bookedSeats,
      });

      return event.save({
        session: dbSession,
      });
    });

    res.json(result);
  })
);

// ============================================================
// 17. DELETE EVENT — ADMIN ONLY
// ============================================================

app.delete(
  '/api/events/:id',

  auth,
  admin,

  wrap(async (req, res) => {
    await tx(async (dbSession) => {
      const event = await Event.findOne({
        _id: req.params.id,
        deleted: false,
      }).session(dbSession);

      if (!event) {
        fail(404, 'Event not found');
      }

      if (event.totalSeats !== event.availableSeats) {
        fail(409, 'Confirmed bookings exist');
      }

      event.deleted = true;

      await event.save({
        session: dbSession,
      });
    });

    res.sendStatus(204);
  })
);

// ============================================================
// 18. ADD EVENT SEATS — ADMIN ONLY
// ============================================================

app.post(
  '/api/events/:id/add-seats',

  auth,
  admin,
  requireJsonObject,

  wrap(async (req, res) => {
    const seats = integer(req.body.seats, 1, 1000000);

    const event = await Event.findOneAndUpdate(
      {
        _id: req.params.id,

        deleted: false,

        totalSeats: {
          $lte: 1000000 - seats,
        },
      },

      {
        $inc: {
          totalSeats: seats,
          availableSeats: seats,
        },
      },

      {
        returnDocument: 'after',
      }
    );

    if (!event) {
      fail(409, 'Event unavailable or capacity exceeded');
    }

    res.json(event);
  })
);

// ============================================================
// 19. BOOK EVENT TICKETS
// ============================================================

async function findBookingReplay(identity, fingerprint, dbSession) {
  const booking = await Booking.findOne(identity).select('+requestFingerprint').session(dbSession);

  if (booking && booking.requestFingerprint !== fingerprint) {
    fail(409, 'Idempotency key already used for a different booking request');
  }

  return booking;
}

app.post(
  '/api/events/:id/book',

  auth,
  requireJsonObject,

  wrap(async (req, res) => {
    const tickets = integer(req.body.tickets, 1, 1000000);
    const eventId = req.params.id;
    if (!mongoose.isObjectIdOrHexString(eventId)) {
      fail(400, 'Invalid resource identifier');
    }

    const key = req.get('Idempotency-Key');
    if (key !== undefined && !/^[A-Za-z0-9._:-]{1,128}$/.test(key)) {
      fail(400, 'Invalid idempotency key');
    }

    const user = req.user._id;
    const identity = key === undefined ? null : { user, idempotencyKey: key };
    const fingerprint = identity && createHash('sha256').update(`${eventId.toLowerCase()}:${tickets}`).digest('hex');

    const outcome = await tx(async (dbSession) => {
      if (identity) {
        const replay = await findBookingReplay(identity, fingerprint, dbSession);
        if (replay) {
          return { booking: replay, created: false };
        }
      }

      // Atomically reserve available seats.
      const event = await Event.findOneAndUpdate(
        {
          _id: eventId,

          deleted: false,

          date: {
            $gt: new Date(),
          },

          availableSeats: {
            $gte: tickets,
          },
        },

        {
          $inc: {
            availableSeats: -tickets,
          },
        },

        {
          returnDocument: 'after',
          session: dbSession,
        }
      );

      if (!event) {
        fail(409, 'Event unavailable or insufficient seats');
      }

      // Create booking inside the same transaction.

      const [newBooking] = await Booking.create(
        [
          {
            user,

            event: event._id,

            tickets,

            ticketPrice: event.price,

            totalPrice: event.price * tickets,

            ...(identity && { idempotencyKey: key, requestFingerprint: fingerprint }),
          },
        ],

        {
          session: dbSession,
        }
      );

      return { booking: newBooking, created: true };
    }).catch(async (err) => {
      // Requests for different events can contend on the same user/key index.
      if (!identity || !isDuplicateKey(err) || err.keyPattern?.idempotencyKey !== 1) {
        throw err;
      }

      const replay = await findBookingReplay(identity, fingerprint, null);
      if (!replay) {
        throw err;
      }

      return { booking: replay, created: false };
    });

    res.status(outcome.created ? 201 : 200).json(outcome.booking);
  })
);

// ============================================================
// 20. GET CUSTOMER BOOKINGS
// ============================================================

app.get(
  '/api/bookings/me',

  auth,

  wrap(async (req, res) => {
    const bookings = await Booking.find({
      user: req.user._id,
    })
      .populate('event')
      .sort({
        createdAt: -1,
      });

    res.json(bookings);
  })
);

// ============================================================
// 21. CANCEL CUSTOMER BOOKING
// ============================================================

app.post(
  '/api/bookings/:id/cancel',

  auth,

  wrap(async (req, res) => {
    const result = await tx(async (dbSession) => {
      // Update booking status.

      const booking = await Booking.findOneAndUpdate(
        {
          _id: req.params.id,

          user: req.user._id,

          status: 'confirmed',
        },

        {
          $set: {
            status: 'cancelled',
          },
        },

        {
          returnDocument: 'after',

          session: dbSession,
        }
      );

      if (!booking) {
        fail(409, 'Booking unavailable for cancellation');
      }

      // Restore the reserved seats.

      const event = await Event.findOneAndUpdate(
        {
          _id: booking.event,

          deleted: false,

          date: {
            $gt: new Date(),
          },
        },

        {
          $inc: {
            availableSeats: booking.tickets,
          },
        },

        {
          session: dbSession,
        }
      );

      if (!event) {
        fail(409, 'Event has started or is unavailable');
      }

      return booking;
    });

    res.json(result);
  })
);

// ============================================================
// 22. ROUTE NOT FOUND HANDLER
// ============================================================

app.get('/api/openapi.json', (_req, res) => res.json(openapi));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi, {
  customSiteTitle: 'Eventline API documentation',
  swaggerOptions: { validatorUrl: null, persistAuthorization: false },
}));

app.use((req, res) => {
  res.status(404).json({
    message: 'Not found',
  });
});

// ============================================================
// 23. GLOBAL ERROR HANDLER
// ============================================================

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(new Error('Request failed after the response started'));
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message });
  }

  if (isDuplicateKey(err)) {
    return res.status(409).json({ message: 'Duplicate value' });
  }

  if (err instanceof mongoose.Error.CastError && err.path === '_id') {
    return res.status(400).json({ message: 'Invalid resource identifier' });
  }

  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: 'Invalid data' });
  }

  console.error('[Eventline API] Unexpected request error');
  res.status(500).json({ message: 'Internal server error' });
});

// ============================================================
// 24. EXPORT EXPRESS APPLICATION
// ============================================================

module.exports = app;
