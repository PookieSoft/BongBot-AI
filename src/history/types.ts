import type { ChatMessage } from '../models/types.js';

export interface ChatHistoryStore {
    /** earlier messages of a conversation, oldest first */
    get(conversationId: string): Promise<ChatMessage[]>;
    /** adds a user's message and its reply */
    save(conversationId: string, message: ChatMessage, reply: ChatMessage): Promise<void>;
}
