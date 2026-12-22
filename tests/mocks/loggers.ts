import { LOGGER } from '@pookiesoft/bongbot-core';
import type { Logger } from '@pookiesoft/bongbot-core';

export class SilentLogger implements Logger {
    info() {}
    debug() {}
    error() {}
}

/** fails like bongbot-core's logger when there is no logs folder */
export class BrokenLogger extends SilentLogger {
    constructor() {
        super();
        throw new Error('unable to open database file');
    }
}

export function useLogger(LoggerClass: new () => Logger) {
    LOGGER.closeAll();
    LOGGER.register('default', LoggerClass);
}
