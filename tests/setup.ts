import { vi, beforeAll, afterEach, afterAll } from 'vitest';
import { LOGGER } from '@pookiesoft/bongbot-core';
import { server } from './mocks/server.js';

// Replace bongbot-core's default (SQLite) logger with a silent one, so tests never write to ./logs
LOGGER.register(
    'default',
    class SilentLogger {
        info() {}
        debug() {}
        error() {}
    }
);

// chat history stays in memory unless a test sets a path
process.env.AI_DATABASE_PATH = ':memory:';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
    server.resetHandlers();
    vi.unstubAllEnvs();
});
afterAll(() => server.close());
