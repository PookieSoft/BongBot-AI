import type { ChatMessage } from '../models/types.js';

const MAX_MESSAGES = 100;
const MAX_CHARACTERS = 20_000;
export const MAX_IDLE_MS = 60 * 60 * 1000;

/** drops the oldest exchanges, a message and its reply at a time, until the rest are within the limits */
export function dropOldest<T extends ChatMessage>(messages: T[]) {
    const kept = [...messages];
    while (isTooLong(kept)) kept.splice(0, 2);
    return kept;
}

function isTooLong(messages: ChatMessage[]) {
    const characters = messages.reduce((total, { content }) => total + content.length, 0);
    return messages.length > MAX_MESSAGES || characters > MAX_CHARACTERS;
}
