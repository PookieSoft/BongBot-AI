import type { ChatMessage } from '../models/types.js';
import type { ChatHistoryStore } from './types.js';

const MAX_MESSAGES = 100;

export class MemoryChatHistoryStore implements ChatHistoryStore {
    private readonly conversations = new Map<string, ChatMessage[]>();

    async get(conversationId: string) {
        return [...(this.conversations.get(conversationId) ?? [])];
    }

    async save(conversationId: string, message: ChatMessage, reply: ChatMessage) {
        const history = this.conversations.get(conversationId) ?? [];
        history.push(message, reply);
        if (history.length > MAX_MESSAGES) history.splice(0, 2);
        this.conversations.set(conversationId, history);
    }
}
