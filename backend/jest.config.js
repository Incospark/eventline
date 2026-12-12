module.exports = {
  testEnvironment: 'node',

  testMatch: ['**/tests/**/*.test.js'],

  testTimeout: 120000,

  clearMocks: true,

  restoreMocks: true,

  resetModules: false,

  verbose: true,

  collectCoverageFrom: ['src/**/*.js'],

  coverageDirectory: 'coverage/unit',

  coverageReporters: ['text', 'html', 'lcov', 'json-summary'],
};
