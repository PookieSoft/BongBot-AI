import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MemoryChatHistoryStore } from '../../src/history/memory_chat_history_store.js';

const HOUR_MS = 60 * 60 * 1000;

describe('MemoryChatHistoryStore', () => {
    it('has no messages for a new conversation', async () => {
        expect(await new MemoryChatHistoryStore().get('new')).toEqual([]);
    });

    it('returns saved exchanges in order', async () => {
        const store = new MemoryChatHistoryStore();
        await saveExchange(store, 'chat', 1);
        await saveExchange(store, 'chat', 2);
        expect(await contents(store, 'chat')).toEqual(['message 1', 'reply 1', 'message 2', 'reply 2']);
    });

    it('keeps conversations apart', async () => {
        const store = new MemoryChatHistoryStore();
        await saveExchange(store, 'one', 1);
        await saveExchange(store, 'two', 2);
        expect(await contents(store, 'one')).toEqual(['message 1', 'reply 1']);
    });

    it('keeps its messages apart from other stores', async () => {
        await saveExchange(new MemoryChatHistoryStore(), 'chat', 1);
        expect(await new MemoryChatHistoryStore().get('chat')).toEqual([]);
    });

    it('is not changed by edits to the returned messages', async () => {
        const store = new MemoryChatHistoryStore();
        await saveExchange(store, 'chat', 1);
        (await store.get('chat')).pop();
        expect(await contents(store, 'chat')).toEqual(['message 1', 'reply 1']);
    });

    it('keeps both exchanges when two are saved at once', async () => {
        const store = new MemoryChatHistoryStore();
        await Promise.all([saveExchange(store, 'chat', 1), saveExchange(store, 'chat', 2)]);
        expect(await contents(store, 'chat')).toEqual(['message 1', 'reply 1', 'message 2', 'reply 2']);
    });

    it('drops the oldest whole exchange past 100 messages', async () => {
        const store = new MemoryChatHistoryStore();
        for (let i = 1; i <= 50; i++) await saveExchange(store, 'chat', i);
        expect(await contents(store, 'chat')).toHaveLength(100);

        await saveExchange(store, 'chat', 51);

        const messages = await contents(store, 'chat');
        expect(messages).toHaveLength(100);
        expect(messages.slice(0, 2)).toEqual(['message 2', 'reply 2']);
        expect(messages.at(-1)).toBe('reply 51');
    });

    it('drops as many of the oldest exchanges as needed to stay within 20,000 characters', async () => {
        const store = new MemoryChatHistoryStore();
        await saveExchange(store, 'chat', 1);
        await saveExchange(store, 'chat', 2);
        await store.save('chat', { role: 'user', content: 'm'.repeat(12_000) }, { role: 'assistant', content: 'r' });
        expect(await contents(store, 'chat')).toHaveLength(6);

        const [message, reply] = ['M'.repeat(10_000), 'R'.repeat(10_000)];
        await store.save('chat', { role: 'user', content: message }, { role: 'assistant', content: reply });

        expect(await contents(store, 'chat')).toEqual([message, reply]);
    });

    it('does not keep an exchange that is too long by itself', async () => {
        const store = new MemoryChatHistoryStore();
        await store.save('chat', { role: 'user', content: 'm'.repeat(20_000) }, { role: 'assistant', content: 'r' });
        expect(await contents(store, 'chat')).toEqual([]);
    });

    describe('when idle', () => {
        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        it('forgets a conversation an hour after its last exchange', async () => {
            const store = new MemoryChatHistoryStore();
            await saveExchange(store, 'chat', 1);
            vi.advanceTimersByTime(HOUR_MS - 1);
            await saveExchange(store, 'chat', 2);
            vi.advanceTimersByTime(HOUR_MS - 1);
            expect(await contents(store, 'chat')).toHaveLength(4);

            vi.advanceTimersByTime(1);

            expect(await contents(store, 'chat')).toEqual([]);
        });

        it('starts afresh when an exchange is saved after the hour', async () => {
            const store = new MemoryChatHistoryStore();
            await saveExchange(store, 'chat', 1);
            vi.advanceTimersByTime(HOUR_MS);
            await saveExchange(store, 'chat', 2);
            expect(await contents(store, 'chat')).toEqual(['message 2', 'reply 2']);
        });

        it('frees the memory of idle conversations when another is saved', async () => {
            const store = new MemoryChatHistoryStore();
            await saveExchange(store, 'idle', 1);
            vi.advanceTimersByTime(HOUR_MS);
            await saveExchange(store, 'active', 2);
            expect([...store['conversations'].keys()]).toEqual(['active']);
        });
    });
});

function saveExchange(store: MemoryChatHistoryStore, conversationId: string, number: number) {
    return store.save(
        conversationId,
        { role: 'user', content: `message ${number}` },
        { role: 'assistant', content: `reply ${number}` }
    );
}

async function contents(store: MemoryChatHistoryStore, conversationId: string) {
    return (await store.get(conversationId)).map(({ content }) => content);
}
