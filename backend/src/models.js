// ============================================================
// 1. IMPORT MONGOOSE
// ============================================================

const mongoose = require('mongoose');

const { Schema } = mongoose;

// ============================================================
// 2. USER DATABASE SCHEMA
// ============================================================

const userSchema = new Schema(
  {
    // Customer or administrator name.

    name: {
      type: String,

      required: true,

      trim: true,
    },

    // Unique user email address.

    email: {
      type: String,

      required: true,

      unique: true,

      lowercase: true,

      trim: true,
    },

    // Encrypted password.

    password: {
      type: String,

      required: true,

      select: false,
    },

    // Role-based access control.

    role: {
      type: String,

      enum: ['user', 'admin'],

      default: 'user',
    },
  },

  {
    timestamps: true,
  }
);

// ============================================================
// 3. EVENT DATABASE SCHEMA
// ============================================================

const eventSchema = new Schema(
  {
    // Unique event identification code.

    code: {
      type: String,

      required: true,

      unique: true,

      uppercase: true,

      trim: true,
    },

    // Event name.

    name: {
      type: String,

      required: true,

      trim: true,
    },

    // Event location.

    venue: {
      type: String,

      required: true,

      trim: true,
    },

    // Event category.

    category: {
      type: String,

      enum: ['Concert', 'Conference', 'Sports', 'Theatre', 'Other'],

      required: true,
    },

    // Event date and time.

    date: {
      type: Date,

      required: true,
    },

    // Ticket price stored in paise.

    price: {
      type: Number,

      required: true,

      min: 0,

      max: 100000000,

      validate: {
        validator: Number.isInteger,

        message: 'Price must be an integer',
      },
    },

    // Maximum event seating capacity.

    totalSeats: {
      type: Number,

      required: true,

      min: 0,

      max: 1000000,

      validate: {
        validator: Number.isInteger,

        message: 'Total seats must be an integer',
      },
    },

    // Remaining available seats.

    availableSeats: {
      type: Number,

      required: true,

      min: 0,

      max: 1000000,

      validate: {
        validator: Number.isInteger,

        message: 'Available seats must be an integer',
      },
    },

    // Soft deletion flag.

    deleted: {
      type: Boolean,

      default: false,
    },
  },

  {
    timestamps: true,
  }
);

// ============================================================
// 4. EVENT DATABASE INDEXES
// ============================================================

// Optimize upcoming event listings.

eventSchema.index({
  deleted: 1,
  date: 1,
  _id: 1,
});

// Optimize category-based event searches.

eventSchema.index({
  deleted: 1,
  category: 1,
  date: 1,
  _id: 1,
});

// ============================================================
// 5. BOOKING DATABASE SCHEMA
// ============================================================

const bookingSchema = new Schema(
  {
    // Reference to the customer.

    user: {
      type: Schema.Types.ObjectId,

      ref: 'User',

      required: true,
    },

    // Reference to the booked event.

    event: {
      type: Schema.Types.ObjectId,

      ref: 'Event',

      required: true,
    },

    // Number of booked tickets.

    tickets: {
      type: Number,

      required: true,

      min: 1,

      max: 1000000,

      validate: {
        validator: Number.isInteger,

        message: 'Ticket quantity must be an integer',
      },
    },

    // Individual ticket price in paise.

    ticketPrice: {
      type: Number,

      required: true,

      min: 0,

      validate: {
        validator: Number.isInteger,

        message: 'Ticket price must be an integer',
      },
    },

    // Total booking price in paise.

    totalPrice: {
      type: Number,

      required: true,

      min: 0,

      validate: {
        validator: Number.isSafeInteger,

        message: 'Invalid total booking price',
      },
    },

    idempotencyKey: {
      type: String,
      select: false,
      immutable: true,
    },

    requestFingerprint: {
      type: String,
      select: false,
      immutable: true,
    },

    // Booking confirmation status.

    status: {
      type: String,

      enum: ['confirmed', 'cancelled'],

      default: 'confirmed',
    },
  },

  {
    timestamps: true,
    toJSON: {
      transform(_booking, json) {
        delete json.idempotencyKey;
        delete json.requestFingerprint;
        return json;
      },
    },
  }
);

// ============================================================
// 6. BOOKING DATABASE INDEXES
// ============================================================

// Optimize customer booking history.

bookingSchema.index({
  user: 1,
  createdAt: -1,
});

// Optimize event-based booking queries.

bookingSchema.index({
  event: 1,
  status: 1,
});

bookingSchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

// ============================================================
// 7. CREATE MONGOOSE MODELS
// ============================================================

const User = mongoose.model('User', userSchema);

const Event = mongoose.model('Event', eventSchema);

const Booking = mongoose.model('Booking', bookingSchema);

// ============================================================
// 8. EXPORT DATABASE MODELS
// ============================================================

module.exports = {
  User,
  Event,
  Booking,
};
