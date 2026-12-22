import type { ChatMessage } from '../models/types.js';
import type { ChatHistoryStore } from './types.js';

const MAX_MESSAGES = 100;
const MAX_CHARACTERS = 20_000;

export class MemoryChatHistoryStore implements ChatHistoryStore {
    private readonly conversations = new Map<string, ChatMessage[]>();

    async get(conversationId: string) {
        return [...(this.conversations.get(conversationId) ?? [])];
    }

    async save(conversationId: string, message: ChatMessage, reply: ChatMessage) {
        const messages = this.conversations.get(conversationId) ?? [];
        messages.push(message, reply);
        while (isTooLong(messages)) messages.splice(0, 2);
        this.conversations.set(conversationId, messages);
    }
}

function isTooLong(messages: ChatMessage[]) {
    const characters = messages.reduce((total, { content }) => total + content.length, 0);
    return messages.length > MAX_MESSAGES || characters > MAX_CHARACTERS;
}
