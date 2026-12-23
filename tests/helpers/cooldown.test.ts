import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Cooldown } from '../../src/helpers/cooldown.js';

describe('Cooldown', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('refuses a user until the time has passed', () => {
        const cooldown = new Cooldown(10);
        expect(cooldown.tryStart('nick')).toBe(true);
        vi.advanceTimersByTime(9_999);
        expect(cooldown.tryStart('nick')).toBe(false);
        vi.advanceTimersByTime(1);
        expect(cooldown.tryStart('nick')).toBe(true);
        expect(cooldown.tryStart('nick')).toBe(false);
    });

    it('keeps users apart', () => {
        const cooldown = new Cooldown(10);
        cooldown.tryStart('nick');
        expect(cooldown.tryStart('bob')).toBe(true);
    });

    it('never refuses anyone when it is 0', () => {
        const cooldown = new Cooldown(0);
        cooldown.tryStart('nick');
        expect(cooldown.tryStart('nick')).toBe(true);
    });

    it.each([-1, NaN])('cannot be %d seconds', (seconds) => {
        expect(() => new Cooldown(seconds)).toThrow(
            `The chat cooldown (AI_COOLDOWN_SECONDS or cooldownSeconds) must be 0 or more seconds, but is ${seconds}`
        );
    });
});
