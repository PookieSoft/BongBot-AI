import { describe, it, expect } from 'vitest';
import * as indexModule from '../src/index.js';
import chatbot, { ChatCommand } from '../src/commands/chat_ai.js';
import { chatgpt, createChatGpt } from '../src/models/chatgpt.js';
import { MemoryChatHistoryStore } from '../src/history/memory_chat_history_store.js';
import { SqliteChatHistoryStore } from '../src/history/sqlite_chat_history_store.js';
import { createGeminiImages, geminiImages } from '../src/images/gemini_images.js';
import { createGemini, gemini } from '../src/models/gemini.js';

describe('index.ts (composite-bot entry point)', () => {
    it('exports the chat command and the ready-made models and picture generator', () => {
        expect({ ...indexModule }).toEqual({
            ChatCommand,
            MemoryChatHistoryStore,
            SqliteChatHistoryStore,
            chatbot,
            chatgpt,
            createChatGpt,
            createGemini,
            createGeminiImages,
            gemini,
            geminiImages,
        });
    });
});
