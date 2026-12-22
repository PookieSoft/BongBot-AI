import type { ChatMessage } from '../models/types.js';
import type { ChatHistoryStore } from './types.js';

const MAX_MESSAGES = 100;
const MAX_CHARACTERS = 20_000;
const MAX_IDLE_MS = 60 * 60 * 1000;

export class MemoryChatHistoryStore implements ChatHistoryStore {
    private readonly conversations = new Map<string, Conversation>();

    async get(conversationId: string) {
        this.removeIdle();
        return [...(this.conversations.get(conversationId)?.messages ?? [])];
    }

    async save(conversationId: string, message: ChatMessage, reply: ChatMessage) {
        this.removeIdle();
        const messages = this.conversations.get(conversationId)?.messages ?? [];
        messages.push(message, reply);
        while (isTooLong(messages)) messages.splice(0, 2);
        this.conversations.set(conversationId, { messages, savedAt: Date.now() });
    }

    private removeIdle() {
        for (const [conversationId, { savedAt }] of this.conversations) {
            if (Date.now() - savedAt >= MAX_IDLE_MS) this.conversations.delete(conversationId);
        }
    }
}

function isTooLong(messages: ChatMessage[]) {
    const characters = messages.reduce((total, { content }) => total + content.length, 0);
    return messages.length > MAX_MESSAGES || characters > MAX_CHARACTERS;
}

interface Conversation {
    messages: ChatMessage[];
    savedAt: number;
}
