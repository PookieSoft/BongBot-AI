import type { ChatMessage } from '../models/types.js';

/** the chat command keeps one conversation per channel, with the channel ID as its `conversationId` */
export interface ChatHistoryStore {
    /** earlier messages of a conversation, oldest first */
    get(conversationId: string): Promise<ChatMessage[]>;
    /** adds a user's message and its reply */
    save(conversationId: string, message: ChatMessage, reply: ChatMessage): Promise<void>;
    /** called when the bot shuts down */
    close?(): void;
}
