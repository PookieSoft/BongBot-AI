import { vi, describe, it, expect, beforeEach } from 'vitest';
import config, { EMBED_BUILDER } from '@pookiesoft/bongbot-core';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';
import type { ChatInputCommandInteraction, Message } from 'discord.js';
import chatbot from '../../src/commands/chat_ai.js';

const { openai, googleai } = config.apis;
const RANDOM_FILE_PAYLOAD = { embeds: [], files: [] } as any;
const FAKE_CLIENT = {
    user: { displayAvatarURL: () => 'https://example.com/avatar.png' },
} as unknown as ExtendedClient;

const mockRandomFileEmbed = vi.spyOn(EMBED_BUILDER.prototype, 'constructEmbedWithRandomFile');

/** chat history is kept per server, so each test uses its own server ID */
let serverId: string;
let serverCount = 0;

describe('chat command', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRandomFileEmbed.mockResolvedValue(RANDOM_FILE_PAYLOAD);
        Object.assign(openai, { active: false, apikey: 'openai_key', model: 'gpt-4o' });
        Object.assign(googleai, {
            active: false,
            apikey: 'google_key',
            model: 'gemini-2.5-flash-lite',
            image_model: 'gemini-2.5-flash-image-preview',
        });
        serverId = `server_${serverCount++}`;
    });

    it('is registered as /chat with a required input option', () => {
        const data = chatbot.data.toJSON();
        expect(data.name).toBe('chat');
        expect(data.options).toEqual([expect.objectContaining({ name: 'input', required: true })]);
    });

    it('describes itself and its input option for the help command', () => {
        expect(chatbot.fullDesc.description).not.toBe('');
        expect(chatbot.fullDesc.options).toEqual([{ name: 'input', description: expect.any(String) }]);
    });

    it('says no AI service is active when neither provider is enabled', async () => {
        expect(await chatbot.execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);
        expect(mockRandomFileEmbed).toHaveBeenCalledWith(
            'Hmph! Why are you trying to talk to me when no AI service is active?'
        );
    });

    it('throws when there is no input', async () => {
        await expect(chatbot.execute(createInteraction({ input: null }), FAKE_CLIENT)).rejects.toThrow(
            'No input provided'
        );
    });

    it('throws when a mention has no text besides the mention', async () => {
        await expect(chatbot.executeLegacy(createMessage('<@!123>'), FAKE_CLIENT)).rejects.toThrow('No input provided');
    });

    it('throws when there is no server ID', async () => {
        await expect(chatbot.execute(createInteraction({ guildId: null }), FAKE_CLIENT)).rejects.toThrow(
            'No server ID available'
        );
    });

    it('throws when the author has no nickname or global name', async () => {
        const member = { nickname: null, user: { globalName: null } };
        await expect(chatbot.execute(createInteraction({ member }), FAKE_CLIENT)).rejects.toThrow(
            'No author ID available'
        );
    });
});

function createInteraction({
    input = 'hello',
    guildId = serverId,
    member = { nickname: 'Nick' },
}: InteractionOptions = {}) {
    return {
        options: { getString: () => input },
        user: { id: 'user_id' },
        guildId,
        guild: { members: { fetch: async () => member } },
    } as unknown as ChatInputCommandInteraction;
}

function createMessage(content: string, member: object = { nickname: 'Nick' }) {
    return {
        content,
        author: { id: 'user_id' },
        guild: { id: serverId, members: { fetch: async () => member } },
    } as unknown as Message;
}

interface InteractionOptions {
    input?: string | null;
    guildId?: string | null;
    member?: object;
}
