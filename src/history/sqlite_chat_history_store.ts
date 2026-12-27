import type { DatabaseSync } from 'node:sqlite';
import { LOGGER, onShutdown } from '@pookiesoft/bongbot-core';
import { readConfig } from '../config.js';
import { openDatabase, runTransaction } from '../helpers/open_database.js';
import type { ChatMessage } from '../models/types.js';
import { dropOldest, MAX_IDLE_MS } from './limits.js';
import type { ChatHistoryStore } from './types.js';

const CLEAN_UP_INTERVAL_MS = 60 * 1000;

/** keeps conversations in a database file, so that they survive restarts */
export class SqliteChatHistoryStore implements ChatHistoryStore {
    private readonly database: DatabaseSync;
    private readonly cleanUpTimer: NodeJS.Timeout;

    constructor(databasePath = readConfig().databasePath) {
        this.database = openDatabase(databasePath);
        onShutdown('the chat history', () => this.close());
        this.removeIdle();
        this.cleanUpTimer = setInterval(() => this.cleanUp(), CLEAN_UP_INTERVAL_MS).unref();
    }

    async get(conversationId: string): Promise<ChatMessage[]> {
        this.removeIdle();
        return this.read(conversationId).map(({ role, content }) => ({ role, content }));
    }

    async save(conversationId: string, message: ChatMessage, reply: ChatMessage) {
        runTransaction(this.database, () => {
            this.removeIdle();
            const insert = this.database.prepare(
                'INSERT INTO messages (conversation_id, role, content, saved_at) VALUES (?, ?, ?, ?)'
            );
            for (const { role, content } of [message, reply]) insert.run(conversationId, role, content, Date.now());
            const messages = this.read(conversationId);
            const dropped = messages.slice(0, messages.length - dropOldest(messages).length);
            const remove = this.database.prepare('DELETE FROM messages WHERE id = ?');
            for (const { id } of dropped) remove.run(id);
        });
    }

    close() {
        clearInterval(this.cleanUpTimer);
        if (this.database.isOpen) this.database.close();
    }

    private read(conversationId: string) {
        return this.database
            .prepare('SELECT id, role, content FROM messages WHERE conversation_id = ? ORDER BY id')
            .all(conversationId) as unknown as (ChatMessage & { id: number })[];
    }

    private removeIdle() {
        this.database
            .prepare(
                `DELETE FROM messages WHERE conversation_id IN (
                    SELECT conversation_id FROM messages GROUP BY conversation_id HAVING MAX(saved_at) <= ?
                )`
            )
            .run(Date.now() - MAX_IDLE_MS);
    }

    /** an error left uncaught in a timer would end the process */
    private cleanUp() {
        try {
            this.removeIdle();
        } catch (error) {
            LOGGER.default.error(error as Error);
        }
    }
}
