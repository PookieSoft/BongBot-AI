import { describe, it, expect } from 'vitest';
import config from '@pookiesoft/bongbot-core';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';
import buildCommands from '../../src/commands/build_commands.js';

describe('buildCommands', () => {
    it('registers the chat command with the active model and returns its Discord payload', () => {
        Object.assign(config.apis.openai, { active: true });
        const client = { commands: new Map() } as unknown as ExtendedClient;

        const payload = buildCommands(client);

        const chat = client.commands.get('chat');
        expect(payload).toEqual([chat.data.toJSON()]);
        expect(chat.fullDesc.description).toContain('ChatGPT');
    });
});
