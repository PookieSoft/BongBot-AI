/** Discord drops replies to a slash command after 15 minutes */
const MAX_TIMEOUT_SECONDS = 900;
const QUOTA_REPLY = "Hmph! I've talked enough today. Come back later.";
const STATUS_TO_REPLY: Record<number, string> = {
    402: QUOTA_REPLY,
    429: QUOTA_REPLY,
    503: "I'm busy right now, baka! Try again in a bit.",
};
const TIMEOUT_REPLY = 'Ugh, I was thinking too hard... Ask me again.';
const DEFAULT_REPLY = "S-something went wrong, and it's not my fault! Try again later.";

export function checkTimeout(seconds: number) {
    if (seconds > 0 && seconds <= MAX_TIMEOUT_SECONDS) return seconds;
    throw new Error(
        `The model timeout (AI_TIMEOUT_SECONDS or timeoutSeconds) must be above 0 and at most ${MAX_TIMEOUT_SECONDS} seconds, but is ${seconds}`
    );
}

/** also stops waiting for calls that ignore the signal */
export async function withTimeout<T>(call: (signal: AbortSignal) => Promise<T>, seconds: number): Promise<T> {
    const controller = new AbortController();
    const result = call(controller.signal);
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
            const error = new ModelTimeoutError(seconds);
            reject(error);
            controller.abort(error);
        }, seconds * 1000);
    });
    return await Promise.race([result, timeout]).finally(() => clearTimeout(timer));
}

/** what to tell the user; never includes the provider's own message, which can expose billing details */
export function getFailureReply(error: unknown): string {
    if (error instanceof ModelTimeoutError) return TIMEOUT_REPLY;
    const { status } = Object(error) as { status?: number };
    return STATUS_TO_REPLY[status!] ?? DEFAULT_REPLY;
}

class ModelTimeoutError extends Error {
    constructor(seconds: number) {
        super(`No reply within ${seconds} seconds`);
    }
}
