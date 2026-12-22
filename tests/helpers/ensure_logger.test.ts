import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LOGGER } from '@pookiesoft/bongbot-core';
import { ensureLogger } from '../../src/helpers/ensure_logger.js';
import { BrokenLogger, SilentLogger, useLogger } from '../mocks/loggers.js';

describe('ensureLogger', () => {
    beforeEach(() => {
        for (const level of ['info', 'debug', 'warn', 'error'] as const) {
            vi.spyOn(console, level).mockReturnValue();
        }
    });
    afterEach(() => {
        useLogger(SilentLogger);
        vi.restoreAllMocks();
    });

    it('keeps a logger that works', () => {
        useLogger(SilentLogger);
        ensureLogger();
        expect(LOGGER.default).toBeInstanceOf(SilentLogger);
        expect(console.warn).not.toHaveBeenCalled();
    });

    it('logs to the console, with one warning, when the logger cannot start', () => {
        useLogger(BrokenLogger);
        ensureLogger();
        ensureLogger();
        const error = new Error('model failed');

        LOGGER.default.info('some info');
        LOGGER.default.debug('some detail');
        LOGGER.default.error(error);

        expect(console.warn).toHaveBeenCalledExactlyOnceWith(
            'Logging to the console instead of ./logs: unable to open database file'
        );
        expect(console.info).toHaveBeenCalledWith('some info');
        expect(console.debug).toHaveBeenCalledWith('some detail');
        expect(console.error).toHaveBeenCalledWith(error);
    });
});
