import { describe, it, expect } from 'vitest';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';
import buildCommands from '../../src/commands/build_commands.js';
import chatbot from '../../src/commands/chat_ai.js';

describe('buildCommands', () => {
    it('registers the chat command on the client and returns its Discord payload', () => {
        const client = { commands: new Map() } as unknown as ExtendedClient;

        expect(buildCommands(client)).toEqual([chatbot.data.toJSON()]);
        expect(client.commands.get('chat')).toBe(chatbot);
    });
});
