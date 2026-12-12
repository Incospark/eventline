// ============================================================
// EVENTLINE - CENTRALIZED VALIDATION UTILITIES
// ============================================================

// ============================================================
// 1. STANDARD API ERROR GENERATOR
// ============================================================

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (status, message) => {
  throw new HttpError(status, message);
};

// ============================================================
// 2. STRICT INTEGER VALIDATION
// ============================================================

const integer = (value, min = 1, max = 1000000) => {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fail(400, 'Invalid numeric value');
  }

  return value;
};

// ============================================================
// 3. STRICT NUMERIC QUERY PARAMETER VALIDATION
// ============================================================

const queryInteger = (value, min = 1, max = 1000000) => {
  // Query parameters must be decimal integer strings.

  if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) {
    fail(400, 'Invalid numeric query parameter');
  }

  // Convert only after validating the input format.

  const parsed = Number(value);

  return integer(parsed, min, max);
};

// ============================================================
// 4. TEXT FIELD VALIDATION
// ============================================================

const string = (value) => {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) {
    fail(400, 'Invalid text field');
  }

  return value.trim();
};

// ============================================================
// 5. LEAP YEAR VALIDATION
// ============================================================

const isLeapYear = (year) => {
  return year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
};

// ============================================================
// 6. CALENDAR DAY VALIDATION
// ============================================================

const daysInMonth = (year, month) => {
  const monthLengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  return monthLengths[month - 1];
};

// ============================================================
// 7. STRICT DATE VALIDATION
// ============================================================

const date = (value) => {
  // Dates must be provided as strings.

  if (typeof value !== 'string') {
    fail(400, 'Invalid date');
  }

  // Supported formats:
  //
  // YYYY-MM-DD
  // YYYY-MM-DDTHH:mm
  // YYYY-MM-DDTHH:mm:ss
  // YYYY-MM-DDTHH:mm:ss.SSS
  //
  // Timestamps without an explicit timezone are interpreted as UTC.

  const datePattern =
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;

  const match = value.match(datePattern);

  if (!match) {
    fail(400, 'Invalid date format');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Validate the calendar month.

  if (month < 1 || month > 12) {
    fail(400, 'Invalid calendar month');
  }

  // Prevent impossible calendar dates from being
  // silently normalized by JavaScript.

  if (day < 1 || day > daysInMonth(year, month)) {
    fail(400, 'Invalid calendar date');
  }

  // Validate time components when present.

  if (match[4] !== undefined) {
    const hour = Number(match[4]);
    const minute = Number(match[5]);

    const second = match[6] === undefined ? 0 : Number(match[6]);

    if (hour > 23 || minute > 59 || second > 59) {
      fail(400, 'Invalid time value');
    }
  }

  // Parse only after validating calendar components.

  const utcInput = match[4] !== undefined && match[8] === undefined ? `${value}Z` : value;
  const parsed = new Date(utcInput);

  if (!Number.isFinite(parsed.getTime())) {
    fail(400, 'Invalid date');
  }

  return parsed;
};

// ============================================================
// 8. EXPORT VALIDATION UTILITIES
// ============================================================

module.exports = {
  HttpError,
  fail,
  integer,
  queryInteger,
  string,
  date,
};
