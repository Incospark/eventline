const { date, fail, integer, queryInteger, string } = require('../src/rules');

const expectHttpError = (action, status, message) => {
  expect(action).toThrow(expect.objectContaining({ status, message }));
};

test.each([0, -1, 1.5, '2', null, Infinity])('rejects invalid ticket quantity %p', (value) => {
  expectHttpError(() => integer(value), 400, 'Invalid numeric value');
});

test('accepts valid quantity', () => expect(integer(2)).toBe(2));

test('rejects invalid date', () => {
  expectHttpError(() => date('invalid'), 400, 'Invalid date format');
});

describe('integer', () => {
  test.each([1, 1_000_000])('accepts default boundary %i', (value) => {
    expect(integer(value)).toBe(value);
  });

  test.each([1_000_001, NaN, Number.MAX_SAFE_INTEGER + 1])('rejects %p after numeric validation', (value) => {
    expectHttpError(() => integer(value), 400, 'Invalid numeric value');
  });

  test('honors a custom range that allows zero', () => {
    expect(integer(0, 0, 100)).toBe(0);
    expect(integer(100, 0, 100)).toBe(100);
    expectHttpError(() => integer(101, 0, 100), 400, 'Invalid numeric value');
  });
});

describe('queryInteger', () => {
  test.each([
    ['001', 1],
    ['1000000', 1_000_000],
  ])('converts decimal string %s to %i', (value, expected) => {
    expect(queryInteger(value)).toBe(expected);
  });

  test.each(['', ' 2', '2 ', '+2', '-2', '2.0', '1e2', '0xff', '\u0662', 2, null, ['2']])(
    'rejects a non-decimal query %p',
    (value) => expectHttpError(() => queryInteger(value), 400, 'Invalid numeric query parameter')
  );

  test('honors the requested query range', () => {
    expect(queryInteger('0', 0, 100)).toBe(0);
    expectHttpError(() => queryInteger('0'), 400, 'Invalid numeric value');
    expectHttpError(() => queryInteger('101', 0, 100), 400, 'Invalid numeric value');
    expectHttpError(() => queryInteger('9007199254740992'), 400, 'Invalid numeric value');
  });
});

describe('string', () => {
  test('trims padded text and accepts the maximum raw length', () => {
    expect(string('  Eventline  ')).toBe('Eventline');
    expect(string('x'.repeat(200))).toHaveLength(200);
  });

  test.each(['', '  \t\n', null, 42, {}, ` ${'x'.repeat(200)}`])('rejects invalid text %p', (value) => {
    expectHttpError(() => string(value), 400, 'Invalid text field');
  });
});

describe('date', () => {
  test.each([
    ['2024-02-29', '2024-02-29T00:00:00.000Z'],
    ['2000-02-29', '2000-02-29T00:00:00.000Z'],
    ['2024-02-29T12:34', '2024-02-29T12:34:00.000Z'],
    ['2024-02-29T12:34Z', '2024-02-29T12:34:00.000Z'],
    ['2024-03-01T00:15:12.34+05:30', '2024-02-29T18:45:12.340Z'],
    ['2024-02-29T23:59:59.9-04:00', '2024-03-01T03:59:59.900Z'],
  ])('parses %s as %s', (value, expected) => {
    expect(date(value).toISOString()).toBe(expected);
  });

  test.each(['2023-02-29', '1900-02-29', '2100-02-29', '2024-04-31', '2024-01-00'])(
    'rejects impossible calendar date %s',
    (value) => expectHttpError(() => date(value), 400, 'Invalid calendar date')
  );

  test.each(['2024-00-01', '2024-13-01'])('rejects impossible month in %s', (value) => {
    expectHttpError(() => date(value), 400, 'Invalid calendar month');
  });

  test.each(['2024-01-01T24:00Z', '2024-01-01T23:60Z', '2024-01-01T23:59:60Z'])(
    'rejects impossible time in %s',
    (value) => expectHttpError(() => date(value), 400, 'Invalid time value')
  );

  test.each(['2024-01-01T12:30+24:00', '2024-01-01T12:30+05:60', null])(
    'rejects invalid date value %p',
    (value) => expectHttpError(() => date(value), 400, 'Invalid date')
  );
});

test('propagates the chosen HTTP status and public message', () => {
  expectHttpError(() => fail(409, 'Conflict'), 409, 'Conflict');
});
