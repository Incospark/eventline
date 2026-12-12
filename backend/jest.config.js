module.exports = {
  testEnvironment: 'node',

  testMatch: ['<rootDir>/tests/**/*.test.js'],
  modulePathIgnorePatterns: ['<rootDir>/.cache/'],

  testTimeout: 120000,

  clearMocks: true,

  restoreMocks: true,

  resetModules: false,

  verbose: true,

  collectCoverageFrom: ['src/**/*.js'],

  coverageDirectory: 'coverage/unit',

  coverageReporters: ['text', 'html', 'lcov', 'json-summary'],
};
