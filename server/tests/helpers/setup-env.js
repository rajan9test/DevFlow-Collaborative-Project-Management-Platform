// Imported first by every test file, before the app, so config/env.js validation passes.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ||= 'test_secret_that_is_definitely_longer_than_32_chars';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@localhost:5432/unused';
process.env.LOG_LEVEL ||= 'silent'; // the shared error handler logs 4xx/5xx; keep test output readable
