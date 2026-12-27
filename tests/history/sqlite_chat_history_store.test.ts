import { vi, describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LOGGER } from '@pookiesoft/bongbot-core';
import { SqliteChatHistoryStore } from '../../src/history/sqlite_chat_history_store.js';
import { createTemporaryFolder } from '../mocks/temporary_folder.js';

const MINUTE_MS = 60 * 1000;
const MESSAGE = { role: 'user', content: 'Nick: a secret' } as const;
const REPLY = { role: 'assistant', content: 'baka' } as const;

describe('SqliteChatHistoryStore', () => {
    afterEach(() => vi.useRealTimers());

    it('still has the conversation after a restart', async () => {
        const file = createFile();
        const before = new SqliteChatHistoryStore(file);
        await before.save('chat', MESSAGE, REPLY);
        before.close();

        const after = new SqliteChatHistoryStore(file);

        expect(await after.get('chat')).toEqual([MESSAGE, REPLY]);
        after.close();
    });

    it('takes its path from the environment by default', async () => {
        const file = createFile();
        vi.stubEnv('AI_DATABASE_PATH', file);
        const store = new SqliteChatHistoryStore();
        await store.save('chat', MESSAGE, REPLY);
        store.close();
        expect(countMessages(file)).toBe(2);
    });

    it('deletes an idle conversation from the disk within a minute, even if nobody chats', async () => {
        vi.useFakeTimers();
        const file = createFile();
        const store = new SqliteChatHistoryStore(file);
        await store.save('chat', MESSAGE, REPLY);
        expect(readFileSync(file).includes(MESSAGE.content)).toBe(true);

        vi.advanceTimersByTime(61 * MINUTE_MS);

        expect(countMessages(file)).toBe(0);
        expect(readFileSync(file).includes(MESSAGE.content)).toBe(false);
        store.close();
    });

    it('deletes conversations that went idle while the bot was off', async () => {
        vi.useFakeTimers();
        const file = createFile();
        const before = new SqliteChatHistoryStore(file);
        await before.save('chat', MESSAGE, REPLY);
        before.close();
        vi.advanceTimersByTime(60 * MINUTE_MS);
        const after = new SqliteChatHistoryStore(file);
        expect(countMessages(file)).toBe(0);
        after.close();
    });

    it('saves neither message when one cannot be saved', async () => {
        const file = createFile();
        const store = new SqliteChatHistoryStore(file);
        await expect(store.save('chat', MESSAGE, { role: 'assistant', content: null as any })).rejects.toThrow();
        expect(await store.get('chat')).toEqual([]);
        await store.save('chat', MESSAGE, REPLY);
        expect(await store.get('chat')).toEqual([MESSAGE, REPLY]);
        store.close();
    });

    it('logs it when idle conversations cannot be deleted, and carries on', async () => {
        vi.useFakeTimers();
        const logError = vi.spyOn(LOGGER.default, 'error');
        const file = createFile();
        const store = new SqliteChatHistoryStore(file);
        const other = new DatabaseSync(file);
        other.exec('DROP TABLE messages');
        other.close();
        vi.advanceTimersByTime(MINUTE_MS);
        expect(logError).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ message: expect.stringContaining('no such table') })
        );
        store.close();
    });

    it('stops its timer when closed, and can be closed twice', () => {
        vi.useFakeTimers();
        const store = new SqliteChatHistoryStore(createFile());
        expect(vi.getTimerCount()).toBe(1);
        store.close();
        store.close();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('closes itself when the process is told to stop', async () => {
        const exit = vi.spyOn(process, 'exit').mockReturnValue(undefined as never);
        const store = new SqliteChatHistoryStore(createFile());

        process.emit('SIGTERM', 'SIGTERM');

        await expect(store.get('chat')).rejects.toThrow('database is not open');
        await vi.waitFor(() => expect(exit).toHaveBeenCalled());
    });
});

function createFile() {
    return path.join(createTemporaryFolder(), 'ai.db');
}

function countMessages(file: string) {
    const database = new DatabaseSync(file);
    const { count } = database.prepare('SELECT COUNT(*) AS count FROM messages').get() as { count: number };
    database.close();
    return count;
}
