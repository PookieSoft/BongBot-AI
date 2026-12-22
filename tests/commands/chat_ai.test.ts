import { vi, describe, it, expect, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import config, { EMBED_BUILDER, LOGGER } from '@pookiesoft/bongbot-core';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';
import type { ChatInputCommandInteraction, Message } from 'discord.js';
import chatbot from '../../src/commands/chat_ai.js';
import { GEMINI_IMAGE_URL, GEMINI_TEXT_URL, OPENAI_URL, geminiReply, server } from '../mocks/server.js';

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

    describe('with OpenAI active', () => {
        beforeEach(() => {
            openai.active = true;
        });

        it('sends the personality prompt and the named message, and shows the reply', async () => {
            const requests = captureOpenAI();

            expect(await chatbot.execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);

            expect(requests).toHaveLength(1);
            expect(requests[0].authorization).toBe('Bearer openai_key');
            expect(requests[0].body).toEqual({
                model: 'gpt-4o',
                messages: [
                    { role: 'system', content: expect.stringContaining('Tsundere') },
                    { role: 'user', content: 'Nick: hello' },
                ],
            });
            expect(mockRandomFileEmbed).toHaveBeenCalledWith('reply 1');
        });

        it('strips mentions from messages', async () => {
            const requests = captureOpenAI();
            await chatbot.executeLegacy(createMessage('<@123> hi there <@!456>'), FAKE_CLIENT);
            expect(requests[0].body.messages.at(-1)).toEqual({ role: 'user', content: 'Nick: hi there' });
        });

        it.each([
            ['slash commands', (member: object) => chatbot.execute(createInteraction({ member }), FAKE_CLIENT)],
            ['mentions', (member: object) => chatbot.executeLegacy(createMessage('hello', member), FAKE_CLIENT)],
        ])('uses the global name when there is no nickname for %s', async (_source, chat) => {
            const requests = captureOpenAI();
            await chat({ nickname: null, user: { globalName: 'Global' } });
            expect(requests[0].body.messages.at(-1)).toEqual({ role: 'user', content: 'Global: hello' });
        });

        it('remembers the conversation for each server separately', async () => {
            const requests = captureOpenAI();
            await chatbot.execute(createInteraction({ input: 'first' }), FAKE_CLIENT);
            await chatbot.execute(createInteraction({ input: 'second' }), FAKE_CLIENT);
            await chatbot.execute(createInteraction({ guildId: `${serverId}_other` }), FAKE_CLIENT);

            expect(requests[1].body.messages.slice(1)).toEqual([
                { role: 'user', content: 'Nick: first' },
                { role: 'assistant', content: 'reply 1' },
                { role: 'user', content: 'Nick: second' },
            ]);
            expect(requests[2].body.messages.slice(1)).toEqual([{ role: 'user', content: 'Nick: hello' }]);
        });

        it('drops the oldest exchange after the first message once history is full', async () => {
            const requests = captureOpenAI();
            for (let i = 0; i <= 50; i++) {
                await chatbot.execute(createInteraction({ input: `message ${i}` }), FAKE_CLIENT);
            }
            const history = requests[50].body.messages.slice(1);
            expect(history).toHaveLength(99);
            expect(history[0].content).toBe('Nick: message 0');
            expect(history[1].content).toBe('reply 2');
            expect(history.at(-1).content).toBe('Nick: message 50');
        });

        it('throws when the API call fails', async () => {
            server.use(http.post(OPENAI_URL, () => new HttpResponse('broken', { status: 500 })));
            await expect(chatbot.execute(createInteraction(), FAKE_CLIENT)).rejects.toThrow(
                'Network response was not ok: 500'
            );
        });

        it('leaves the history unchanged when the API call fails', async () => {
            await chatbot.execute(createInteraction({ input: 'first' }), FAKE_CLIENT);
            server.use(http.post(OPENAI_URL, () => new HttpResponse(null, { status: 500 })));
            await expect(chatbot.execute(createInteraction({ input: 'lost' }), FAKE_CLIENT)).rejects.toThrow();

            const requests = captureOpenAI();
            await chatbot.execute(createInteraction({ input: 'second' }), FAKE_CLIENT);
            expect(requests[0].body.messages.slice(1)).toEqual([
                { role: 'user', content: 'Nick: first' },
                { role: 'assistant', content: 'openai response' },
                { role: 'user', content: 'Nick: second' },
            ]);
        });

        it('takes precedence when Google AI is also active', async () => {
            googleai.active = true;
            const requests = captureOpenAI();
            await chatbot.execute(createInteraction(), FAKE_CLIENT);
            expect(requests).toHaveLength(1);
        });
    });

    describe('with Google AI active', () => {
        beforeEach(() => {
            googleai.active = true;
        });

        it('shows the reply with a generated image and footer', async () => {
            const { embeds, files } = (await chatbot.execute(createInteraction(), FAKE_CLIENT)) as any;

            expect(embeds[0].toJSON()).toEqual({
                description: '### gemini response',
                thumbnail: { url: 'attachment://tsundere.png' },
                footer: {
                    text: expect.stringContaining('Images and text are AI generated'),
                    icon_url: 'https://example.com/avatar.png',
                },
            });
            expect(files[0].name).toBe('tsundere.png');
            expect(files[0].attachment.toString()).toBe('image');
            expect(mockRandomFileEmbed).not.toHaveBeenCalled();
        });

        it('sends the personality prompt and each message once, with its author', async () => {
            const bodies = captureGemini(GEMINI_TEXT_URL, [{ text: 'gemini response' }]);
            await chatbot.execute(createInteraction({ input: 'first' }), FAKE_CLIENT);
            await chatbot.execute(createInteraction({ input: 'second' }), FAKE_CLIENT);

            expect(JSON.stringify(bodies[1].systemInstruction)).toContain('Tsundere');
            expect(bodies[0].contents).toEqual([{ role: 'user', parts: [{ text: 'Nick: first' }] }]);
            expect(bodies[1].contents).toEqual([
                { role: 'user', parts: [{ text: 'Nick: first' }] },
                { role: 'model', parts: [{ text: 'gemini response' }] },
                { role: 'user', parts: [{ text: 'Nick: second' }] },
            ]);
        });

        it('asks for an image that matches the reply', async () => {
            const bodies = captureGemini(GEMINI_IMAGE_URL, []);
            await chatbot.execute(createInteraction(), FAKE_CLIENT);
            expect(bodies[0].contents[0].parts[0].text).toContain('text response: gemini response');
        });

        it('logs the failure and falls back to a random file when no image is returned', async () => {
            const logError = vi.spyOn(LOGGER.default, 'error');
            captureGemini(GEMINI_IMAGE_URL, [{ text: 'no image' }]);

            expect(await chatbot.execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);

            expect(mockRandomFileEmbed).toHaveBeenCalledWith('gemini response');
            expect(logError).toHaveBeenCalledWith(
                expect.objectContaining({ message: expect.stringContaining('Image generation failed') })
            );
        });

        it('falls back to a random file when the image API fails', async () => {
            server.use(http.post(GEMINI_IMAGE_URL, () => new HttpResponse(null, { status: 500 })));
            expect(await chatbot.execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);
            expect(mockRandomFileEmbed).toHaveBeenCalledWith('gemini response');
        });

        it('throws when the reply has no text', async () => {
            captureGemini(GEMINI_TEXT_URL, [{ text: '' }]);
            await expect(chatbot.execute(createInteraction(), FAKE_CLIENT)).rejects.toThrow(
                'No response from AI - potentially malicious prompt?'
            );
        });

        it.each([
            ['the API call fails', () => new HttpResponse(null, { status: 503 })],
            ['the reply has no text', () => HttpResponse.json(geminiReply([{ text: '' }]))],
        ])('leaves the history unchanged when %s', async (_reason, respond) => {
            await chatbot.execute(createInteraction({ input: 'first' }), FAKE_CLIENT);
            server.use(http.post(GEMINI_TEXT_URL, respond));
            await expect(chatbot.execute(createInteraction({ input: 'lost' }), FAKE_CLIENT)).rejects.toThrow();

            const bodies = captureGemini(GEMINI_TEXT_URL, [{ text: 'gemini response' }]);
            await chatbot.execute(createInteraction({ input: 'second' }), FAKE_CLIENT);
            expect(bodies[0].contents).toEqual([
                { role: 'user', parts: [{ text: 'Nick: first' }] },
                { role: 'model', parts: [{ text: 'gemini response' }] },
                { role: 'user', parts: [{ text: 'Nick: second' }] },
            ]);
        });

        it('throws when the API key is missing', async () => {
            googleai.apikey = null;
            await expect(chatbot.execute(createInteraction(), FAKE_CLIENT)).rejects.toThrow('Google API key not set');
        });
    });
});

/** records Gemini request bodies and answers them with the given parts */
function captureGemini(url: string, parts: object[]) {
    const bodies: any[] = [];
    server.use(
        http.post(url, async ({ request }) => {
            bodies.push(await request.json());
            return HttpResponse.json(geminiReply(parts));
        })
    );
    return bodies;
}

/** records OpenAI requests and answers them with "reply 1", "reply 2", ... */
function captureOpenAI() {
    const requests: { authorization: string | null; body: any }[] = [];
    server.use(
        http.post(OPENAI_URL, async ({ request }) => {
            requests.push({ authorization: request.headers.get('authorization'), body: await request.json() });
            return HttpResponse.json({ choices: [{ message: { content: `reply ${requests.length}` } }] });
        })
    );
    return requests;
}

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
