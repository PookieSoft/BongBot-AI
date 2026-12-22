import { describe, it, expect } from 'vitest';
import { MemoryChatHistoryStore } from '../../src/history/memory_chat_history_store.js';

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

    it('drops the oldest exchange after the first message once full', async () => {
        const store = new MemoryChatHistoryStore();
        for (let i = 0; i < 50; i++) await saveExchange(store, 'chat', i);
        const messages = await contents(store, 'chat');
        expect(messages).toHaveLength(98);
        expect(messages.slice(0, 2)).toEqual(['message 0', 'reply 1']);
        expect(messages.at(-1)).toBe('reply 49');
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
