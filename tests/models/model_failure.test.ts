import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getFailureReply, withTimeout } from '../../src/models/model_failure.js';

const TIMEOUT_SECONDS = 30;
const TIMEOUT_MS = TIMEOUT_SECONDS * 1000;

describe('withTimeout', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('returns the result of a call that finishes in time', async () => {
        const call = new Promise((resolve) => setTimeout(() => resolve('done'), TIMEOUT_MS - 1));
        const result = withTimeout(() => call, TIMEOUT_SECONDS);
        await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
        expect(await result).toBe('done');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('passes on the error of a call that fails in time', async () => {
        const error = new Error('broken');
        await expect(withTimeout(() => Promise.reject(error), TIMEOUT_SECONDS)).rejects.toBe(error);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('leaves no timer behind when a call throws straight away', async () => {
        const error = new Error('broken');
        const call = () => {
            throw error;
        };
        await expect(withTimeout(call, TIMEOUT_SECONDS)).rejects.toBe(error);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('fails a call that takes 30 seconds', async () => {
        const outcome = Promise.race([
            withTimeout(() => new Promise(() => {}), TIMEOUT_SECONDS).catch(String),
            waitFor(TIMEOUT_MS + 1),
        ]);
        await vi.advanceTimersByTimeAsync(TIMEOUT_MS + 1);
        expect(await outcome).toContain('No reply within 30 seconds');
    });

    it('cancels a call that takes 30 seconds, and not before', async () => {
        const { signal, error } = startCall();
        await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
        expect(signal.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(signal.aborted).toBe(true);
        expect(signal.reason).toBe(await error);
    });

    it('does not cancel a call that finished in time', async () => {
        let signal: AbortSignal | undefined;
        await withTimeout(async (given) => {
            signal = given;
        }, TIMEOUT_SECONDS);
        await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
        expect(signal!.aborted).toBe(false);
    });
});

describe('getFailureReply', () => {
    it.each([
        [402, "Hmph! I've talked enough today. Come back later."],
        [429, "Hmph! I've talked enough today. Come back later."],
        [503, "I'm busy right now, baka! Try again in a bit."],
    ])('answers status %i in character', (status, reply) => {
        expect(getFailureReply(Object.assign(new Error('secret details'), { status }))).toBe(reply);
    });

    it('answers a timeout in character', async () => {
        vi.useFakeTimers();
        const error = withTimeout(() => new Promise(() => {}), TIMEOUT_SECONDS).catch((error) => error);
        const outcome = Promise.race([error, waitFor(TIMEOUT_MS + 1)]);
        await vi.advanceTimersByTimeAsync(TIMEOUT_MS + 1);
        vi.useRealTimers();
        expect(getFailureReply(await outcome)).toBe('Ugh, I was thinking too hard... Ask me again.');
    });

    it.each([
        ['another status', Object.assign(new Error('secret details'), { status: 500 })],
        ['no status', new Error('secret details')],
        ['something that is not an error', 'secret details'],
        ['nothing', undefined],
    ])('answers %s without its details', (_reason, error) => {
        expect(getFailureReply(error)).toBe("S-something went wrong, and it's not my fault! Try again later.");
    });
});

function startCall() {
    let signal: AbortSignal;
    const error = withTimeout((given) => {
        signal = given;
        return new Promise(() => {});
    }, TIMEOUT_SECONDS).catch((error) => error);
    return { signal: signal!, error };
}

function waitFor(ms: number) {
    return new Promise((resolve) => setTimeout(() => resolve('still waiting'), ms));
}
