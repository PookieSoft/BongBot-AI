const TIMEOUT_MS = 30_000;
const QUOTA_REPLY = "Hmph! I've talked enough today. Come back later.";
const STATUS_TO_REPLY: Record<number, string> = {
    402: QUOTA_REPLY,
    429: QUOTA_REPLY,
    503: "I'm busy right now, baka! Try again in a bit.",
};
const TIMEOUT_REPLY = 'Ugh, I was thinking too hard... Ask me again.';
const DEFAULT_REPLY = "S-something went wrong, and it's not my fault! Try again later.";

export async function withTimeout<T>(call: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new ModelTimeoutError()), TIMEOUT_MS);
    });
    return await Promise.race([call, timeout]).finally(() => clearTimeout(timer));
}

/** what to tell the user; never includes the provider's own message, which can expose billing details */
export function getFailureReply(error: unknown): string {
    if (error instanceof ModelTimeoutError) return TIMEOUT_REPLY;
    const { status } = Object(error) as { status?: number };
    return STATUS_TO_REPLY[status!] ?? DEFAULT_REPLY;
}

class ModelTimeoutError extends Error {
    constructor() {
        super(`No reply within ${TIMEOUT_MS / 1000} seconds`);
    }
}
