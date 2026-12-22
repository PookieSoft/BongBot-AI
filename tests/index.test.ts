import { describe, it, expect } from 'vitest';
import * as indexModule from '../src/index.js';
import chatbot from '../src/commands/chat_ai.js';

describe('index.ts (composite-bot entry point)', () => {
    it('exports the ready-to-register chat command', () => {
        expect((indexModule as any).chatbot).toBe(chatbot);
    });
});
