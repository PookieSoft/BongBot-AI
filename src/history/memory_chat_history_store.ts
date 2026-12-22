import type { ChatMessage } from '../models/types.js';
import { dropOldest, MAX_IDLE_MS } from './limits.js';
import type { ChatHistoryStore } from './types.js';

export class MemoryChatHistoryStore implements ChatHistoryStore {
    private readonly conversations = new Map<string, Conversation>();

    async get(conversationId: string) {
        this.removeIdle();
        return [...(this.conversations.get(conversationId)?.messages ?? [])];
    }

    async save(conversationId: string, message: ChatMessage, reply: ChatMessage) {
        this.removeIdle();
        const messages = this.conversations.get(conversationId)?.messages ?? [];
        this.conversations.set(conversationId, {
            messages: dropOldest([...messages, message, reply]),
            savedAt: Date.now(),
        });
    }

    private removeIdle() {
        for (const [conversationId, { savedAt }] of this.conversations) {
            if (Date.now() - savedAt >= MAX_IDLE_MS) this.conversations.delete(conversationId);
        }
    }
}

interface Conversation {
    messages: ChatMessage[];
    savedAt: number;
}
