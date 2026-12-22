import { LOGGER } from '@pookiesoft/bongbot-core';
import type { Logger } from '@pookiesoft/bongbot-core';

/** bongbot-core's logger throws if there is no logs folder; from Caller, that would end the process */
export function ensureLogger() {
    try {
        void LOGGER.default;
    } catch (error) {
        console.warn(`Logging to the console instead of ./logs: ${(error as Error).message}`);
        LOGGER.register('default', ConsoleLogger);
    }
}

class ConsoleLogger implements Logger {
    info(message: string) {
        console.info(message);
    }

    debug(message: string) {
        console.debug(message);
    }

    error(error: Error) {
        console.error(error);
    }
}
