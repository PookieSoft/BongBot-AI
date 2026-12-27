import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ChannelType, Client, GuildMember, InteractionContextType } from 'discord.js';
import { EMBED_BUILDER, LOGGER } from '@pookiesoft/bongbot-core';
import type { ChatInputCommandInteraction, Message } from 'discord.js';
import { http, HttpResponse } from 'msw';
import chatbot, { ChatCommand } from '../../src/commands/chat_ai.js';
import { MemoryChatHistoryStore } from '../../src/history/memory_chat_history_store.js';
import type { ChatHistoryStore } from '../../src/history/types.js';
import type { FoundImage, ImageProvider, ImageRequest } from '../../src/images/types.js';
import type { AiModel, ChatRequest } from '../../src/models/types.js';
import { GEMINI_IMAGE_URL, geminiReply, server } from '../mocks/server.js';
import { createTemporaryFolder } from '../mocks/temporary_folder.js';

const SERVER_ID = 'server_id';
const CHANNEL_ID = 'channel_id';
const TIMEOUT_MS = 30_000;
const BOT_ID = '100000000000000001';
const BOB_ID = '100000000000000002';
const STRANGER_ID = '100000000000000003';
const ROLE_ID = '100000000000000004';
const OTHER_CHANNEL_ID = '100000000000000005';
const UNKNOWN_ID = '100000000000000006';
const RANDOM_FILE_PAYLOAD = { embeds: [], files: [] } as any;
const FAKE_CLIENT = {
    user: { id: BOT_ID, displayAvatarURL: () => 'https://example.com/avatar.png' },
} as unknown as Client;

const mockRandomFileEmbed = vi.spyOn(EMBED_BUILDER.prototype, 'constructEmbedWithRandomFile');

describe('chat command', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRandomFileEmbed.mockResolvedValue(RANDOM_FILE_PAYLOAD);
    });

    it('is registered as /chat with a required input option', () => {
        const chat = chatbot.getData(createModel());
        expect(chat).toBeInstanceOf(ChatCommand);
        expect(chat.data.name).toBe('chat');
        expect(chat.toJSON()).toEqual(chat.data.toJSON());
        expect(chat.toJSON().options).toEqual([expect.objectContaining({ name: 'input', required: true })]);
    });

    it('is offered only in servers', () => {
        expect(chatbot.getData(createModel()).toJSON().contexts).toEqual([InteractionContextType.Guild]);
    });

    it('names its model and describes its input option for the help command', () => {
        const { fullDesc } = chatbot.getData(createModel());
        expect(fullDesc.description).toContain('Fake Model');
        expect(fullDesc.options).toEqual([{ name: 'input', description: expect.any(String) }]);
    });

    it('sends the persona and the named message to the model, and shows the reply', async () => {
        const model = createModel();

        expect(await chatbot.getData(model).execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);

        expect(model.requests).toEqual([
            {
                context: expect.stringContaining('Tsundere'),
                history: [],
                message: { role: 'user', content: 'Nick: hello' },
                signal: expect.any(AbortSignal),
            },
        ]);
        expect(mockRandomFileEmbed).toHaveBeenCalledWith('reply 1');
    });

    it("replaces the persona with the developer's own, but still explains the names", async () => {
        const model = createModel();
        const standard = createModel();

        await chatbot.getData(model, { context: 'You are a pirate.' }).execute(createInteraction(), FAKE_CLIENT);
        await chatbot.getData(standard).execute(createInteraction(), FAKE_CLIENT);

        const [{ context }] = model.requests;
        expect(context).toMatch(/^You are a pirate\./);
        expect(context).not.toMatch(/tsundere/i);
        for (const sent of [context, standard.requests[0].context]) {
            expect(sent).toContain("Each user message starts with its author's name");
        }
    });

    it.each([
        ["removes the bot's mention", `<@${BOT_ID}> hi there`, 'hi there'],
        ["removes the bot's nickname mention", `hi there <@!${BOT_ID}>`, 'hi there'],
        [
            'names another user by their server nickname',
            `<@${BOT_ID}> what do you think of <@${BOB_ID}>?`,
            'what do you think of @Bob?',
        ],
        ['names a nickname mention of another user', `<@${BOT_ID}> hug <@!${BOB_ID}>`, 'hug @Bob'],
        ['names a user who is not in the server', `<@${BOT_ID}> hug <@${STRANGER_ID}>`, 'hug @Stranger'],
        [
            'names roles and channels',
            `<@${BOT_ID}> tell <@&${ROLE_ID}> in <#${OTHER_CHANNEL_ID}>`,
            'tell @Mods in #general',
        ],
    ])('%s', async (_description, content, expected) => {
        const model = createModel();
        await chatbot.getData(model).executeLegacy(createMessage(content), FAKE_CLIENT);
        expect(model.requests[0].message.content).toBe(`Nick: ${expected}`);
    });

    describe('mentions in /chat', () => {
        it.each([
            [
                'names a user by their server nickname',
                `is <@${BOB_ID}> or <@!${BOB_ID}> nice?`,
                'is @Bob or @Bob nice?',
            ],
            ['names a user who is not in the server', `hug <@${STRANGER_ID}>`, 'hug @Stranger'],
            ['names the bot', `is <@${BOT_ID}> nice?`, 'is @BongBot nice?'],
            ['names roles and channels', `tell <@&${ROLE_ID}> in <#${OTHER_CHANNEL_ID}>`, 'tell @Mods in #general'],
            ['leaves the code of an unknown user', `hug <@${UNKNOWN_ID}>`, `hug <@${UNKNOWN_ID}>`],
        ])('%s', async (_description, input, expected) => {
            const model = createModel();
            await chatbot.getData(model).execute(createInteraction({ input }), FAKE_CLIENT);
            expect(model.requests[0].message.content).toBe(`Nick: ${expected}`);
        });

        it('leaves the codes when the channel is not available', async () => {
            const model = createModel();
            const input = `hug <@${BOB_ID}>`;
            await chatbot.getData(model).execute(createInteraction({ input, channel: null }), FAKE_CLIENT);
            expect(model.requests[0].message.content).toBe(`Nick: ${input}`);
        });

        it('looks up at most 10 users', async () => {
            const channel = createChannel();
            const lookUp = vi.spyOn(channel.guild.members, 'fetch');
            const input = Array.from({ length: 11 }, (_, i) => `<@${BigInt(UNKNOWN_ID) + BigInt(i)}>`).join(' ');
            await chatbot.getData(createModel()).execute(createInteraction({ input, channel }), FAKE_CLIENT);
            expect(lookUp).toHaveBeenCalledTimes(10);
        });
    });

    it.each([
        ['nickname', { nick: 'Nick', global_name: 'Global' }, 'Nick'],
        ['display name when there is no nickname', { nick: null, global_name: 'Global' }, 'Global'],
        ['username when there is no other name', { nick: null, global_name: null }, 'user_name'],
    ])("uses the author's %s", async (_description, names, expected) => {
        const model = createModel();
        const chat = chatbot.getData(model);
        const member = createMember(names);
        await chat.execute(createInteraction({ member }), FAKE_CLIENT);
        await chat.executeLegacy(createMessage('hello', member), FAKE_CLIENT);
        expect(model.requests.map(({ message }) => message.content)).toEqual([
            `${expected}: hello`,
            `${expected}: hello`,
        ]);
    });

    it.each([
        ['there is no input', { input: null }, 'No input provided'],
        [
            'the bot is not in the server',
            { guildId: SERVER_ID, guild: null },
            'Chat only works in servers that the bot has joined',
        ],
    ])('throws without calling the model when %s', async (_reason, options, error) => {
        const model = createModel();
        await expect(chatbot.getData(model).execute(createInteraction(options), FAKE_CLIENT)).rejects.toThrow(error);
        expect(model.requests).toEqual([]);
    });

    it('throws a clear error when a mention comes from outside a server', async () => {
        const model = createModel();
        const message = Object.assign(createMessage('hello'), { guild: null });
        await expect(chatbot.getData(model).executeLegacy(message, FAKE_CLIENT)).rejects.toThrow(
            'Chat only works in servers that the bot has joined'
        );
        expect(model.requests).toEqual([]);
    });

    it('throws when a mention has no text besides the mention', async () => {
        await expect(
            chatbot.getData(createModel()).executeLegacy(createMessage(`<@!${BOT_ID}>`), FAKE_CLIENT)
        ).rejects.toThrow('No input provided');
    });

    describe('log', () => {
        const DETAILED = { text: 'a secret reply', model: 'fake-1', tokens: 42 };

        it.each([
            ['the model, time and tokens', DETAILED, 'Chat reply from fake-1 in 1500 ms (42 tokens)'],
            [
                'what it knows of a model that returns only text',
                'a secret reply',
                'Chat reply from Fake Model in 1500 ms',
            ],
        ])('has %s, but no messages', async (_description, reply, expected) => {
            vi.useFakeTimers();
            const logged = vi.spyOn(LOGGER.default, 'info');
            const model: AiModel = {
                name: 'Fake Model',
                async reply() {
                    vi.advanceTimersByTime(1_500);
                    return reply;
                },
            };
            const interaction = createInteraction();

            await chatbot.getData(model).execute(interaction, FAKE_CLIENT);
            vi.useRealTimers();

            expect(logged).toHaveBeenCalledExactlyOnceWith(expected, undefined, { id: interaction.id });
            expect(mockRandomFileEmbed).toHaveBeenCalledExactlyOnceWith('a secret reply');
        });

        it.each([
            ['command', (chat: ChatCommand) => chat.execute(createInteraction(), FAKE_CLIENT), 'interaction_id'],
            ['mention', (chat: ChatCommand) => chat.executeLegacy(createMessage('hello'), FAKE_CLIENT), 'message_id'],
        ])('links every error to its %s', async (_description, run, id) => {
            const logged = vi.spyOn(LOGGER.default, 'error');
            const failure = new Error('failed');
            const fail = vi.fn().mockRejectedValue(failure);
            const options = { history: { get: async () => [], save: fail }, imageProvider: { find: fail } };

            await run(chatbot.getData({ name: 'Broken', reply: fail }, options));
            await run(chatbot.getData(createModel(), options));

            expect(logged.mock.calls).toEqual([
                [failure, { id }],
                [failure, { id }],
                [failure, { id }],
            ]);
        });
    });

    describe('history', () => {
        it('survives a restart by default', async () => {
            vi.stubEnv('AI_DATABASE_PATH', path.join(createTemporaryFolder(), 'ai.db'));
            const before = chatbot.getData(createModel());
            await before.execute(createInteraction(), FAKE_CLIENT);
            before.close();
            const model = createModel();
            const after = chatbot.getData(model);
            await after.execute(createInteraction(), FAKE_CLIENT);
            after.close();
            expect(model.requests[0].history).toEqual([
                { role: 'user', content: 'Nick: hello' },
                { role: 'assistant', content: 'reply 1' },
            ]);
        });

        it('closes any history store when the process is told to stop', async () => {
            const exit = vi.spyOn(process, 'exit').mockReturnValue(undefined as never);
            const history = { get: vi.fn(), save: vi.fn(), close: vi.fn() };
            chatbot.getData(createModel(), { history });

            process.emit('SIGTERM', 'SIGTERM');

            expect(history.close).toHaveBeenCalledOnce();
            await vi.waitFor(() => expect(exit).toHaveBeenCalled());
            exit.mockRestore();
        });

        it('is kept in memory, with a warning, when the database folder does not exist', async () => {
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
            const folder = path.join(createTemporaryFolder(), 'missing');
            const file = path.join(folder, 'ai.db');
            vi.stubEnv('AI_DATABASE_PATH', file);
            const model = createModel();
            const chat = chatbot.getData(model, { cooldownSeconds: 0 });

            await chat.execute(createInteraction(), FAKE_CLIENT);
            await chat.execute(createInteraction(), FAKE_CLIENT);

            expect(model.requests[1].history).toHaveLength(2);
            expect(existsSync(folder)).toBe(false);
            expect(warn).toHaveBeenCalledWith(
                `The folder of "${file}" (AI_DATABASE_PATH) does not exist, so chat history is kept in memory and lost on restart.`
            );
            expect(() => chat.close()).not.toThrow();
        });

        it('does not start with a database that cannot be opened', () => {
            const file = path.join(createTemporaryFolder(), 'ai.db');
            writeFileSync(file, 'not a database, but long enough to be read as a broken one'.repeat(20));
            vi.stubEnv('AI_DATABASE_PATH', file);
            expect(() => chatbot.getData(createModel())).toThrow('Cannot open the AI database');
        });

        it('is described in the help text when the bot keeps it, but not when a host supplies the store', () => {
            const note = 'kept until about an hour after the last one';
            const history = new MemoryChatHistoryStore();
            expect(chatbot.getData(createModel()).fullDesc.description).toContain(note);
            expect(chatbot.getData(createModel(), { history }).fullDesc.description).not.toContain(note);
        });

        it('can use a store that has nothing to close', () => {
            const history = new MemoryChatHistoryStore();
            expect(() => chatbot.getData(createModel(), { history }).close()).not.toThrow();
        });

        it('still shows the reply when it cannot be saved, and logs why', async () => {
            const error = new Error('disk full');
            const logged = vi.spyOn(LOGGER.default, 'error');
            const history = { get: async () => [], save: vi.fn().mockRejectedValue(error) };
            await chatbot.getData(createModel(), { history }).execute(createInteraction(), FAKE_CLIENT);
            expect(mockRandomFileEmbed).toHaveBeenCalledExactlyOnceWith('reply 1');
            expect(logged).toHaveBeenCalledExactlyOnceWith(error, { id: 'interaction_id' });
        });

        it('remembers the conversation for each channel separately', async () => {
            const model = createModel();
            const chat = chatbot.getData(model);
            await chat.execute(createInteraction({ input: 'first' }), FAKE_CLIENT);
            await chat.execute(createInteraction({ input: 'second' }), FAKE_CLIENT);
            await chat.execute(createInteraction({ channelId: 'other_channel' }), FAKE_CLIENT);

            expect(model.requests[1].history).toEqual([
                { role: 'user', content: 'Nick: first' },
                { role: 'assistant', content: 'reply 1' },
            ]);
            expect(model.requests[2].history).toEqual([]);
        });

        it('is shared by slash commands and mentions in the same channel', async () => {
            const model = createModel();
            const chat = chatbot.getData(model);
            await chat.execute(createInteraction({ input: 'first' }), FAKE_CLIENT);
            await chat.executeLegacy(createMessage('second'), FAKE_CLIENT);
            await chat.executeLegacy(createMessage('third', undefined, 'other_channel'), FAKE_CLIENT);

            expect(model.requests[1].history).toHaveLength(2);
            expect(model.requests[2].history).toEqual([]);
        });

        it('is not shared between commands', async () => {
            const model = createModel();
            await chatbot.getData(createModel()).execute(createInteraction(), FAKE_CLIENT);
            await chatbot.getData(model).execute(createInteraction(), FAKE_CLIENT);
            expect(model.requests[0].history).toEqual([]);
        });

        it('is kept in the given store', async () => {
            const earlier = { role: 'user' as const, content: 'Nick: earlier' };
            const history = {
                get: vi.fn<ChatHistoryStore['get']>().mockResolvedValue([earlier]),
                save: vi.fn<ChatHistoryStore['save']>().mockResolvedValue(),
            };
            const model = createModel();

            await chatbot.getData(model, { history }).execute(createInteraction(), FAKE_CLIENT);

            expect(history.get).toHaveBeenCalledWith(CHANNEL_ID);
            expect(model.requests[0].history).toEqual([earlier]);
            expect(history.save).toHaveBeenCalledExactlyOnceWith(
                CHANNEL_ID,
                { role: 'user', content: 'Nick: hello' },
                { role: 'assistant', content: 'reply 1' }
            );
        });

        it('is unchanged when the model fails', async () => {
            const model = createModel();
            const chat = chatbot.getData(model);
            vi.spyOn(model, 'reply').mockRejectedValueOnce(new Error('model failed'));

            await chat.execute(createInteraction({ input: 'lost' }), FAKE_CLIENT);
            await chat.execute(createInteraction(), FAKE_CLIENT);

            expect(model.requests[0].history).toEqual([]);
        });
    });

    describe('long replies', () => {
        const LONGEST = 'a'.repeat(4_092);
        const SHORTENED = `${'a'.repeat(4_091)}…`;

        it.each([
            ['keeps a reply at the limit', LONGEST, LONGEST],
            ['shortens a reply over the limit', `${LONGEST}a`, SHORTENED],
            ['does not cut an emoji in half', `${'a'.repeat(4_090)}😀bc`, `${'a'.repeat(4_090)}…`],
        ])('%s, with and without an image', async (_description, reply, expected) => {
            const model = createModel();
            vi.spyOn(model, 'reply').mockResolvedValue(reply);
            const imageProvider = createImageProvider({
                data: Buffer.from('picture'),
                filename: 'found.png',
            });

            await chatbot.getData(model).execute(createInteraction(), FAKE_CLIENT);
            const withImage = await chatbot
                .getData(model, { imageSearch: 'tsundere', imageProvider })
                .execute(createInteraction(), FAKE_CLIENT);

            expect(mockRandomFileEmbed.mock.calls).toEqual([[expected]]);
            expect((withImage as any).embeds[0].toJSON().description).toBe(`### ${expected}`);
        });

        it('remembers the reply as it was sent', async () => {
            const model = createModel();
            const reply = vi.spyOn(model, 'reply').mockResolvedValue(`${LONGEST}a`);
            const chat = chatbot.getData(model);
            await chat.execute(createInteraction(), FAKE_CLIENT);
            await chat.execute(createInteraction(), FAKE_CLIENT);
            expect(reply.mock.calls[1][0].history[1].content).toBe(SHORTENED);
        });
    });

    describe('cooldown', () => {
        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        it('answers a second message within 10 seconds without calling the model', async () => {
            const model = createModel();
            const chat = chatbot.getData(model);
            await chat.execute(createInteraction({ userId: 'nick' }), FAKE_CLIENT);
            vi.advanceTimersByTime(9_999);

            const message = createMessage('hello', undefined, 'other_channel', 'nick');
            expect(await chat.executeLegacy(message, FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);

            expect(mockRandomFileEmbed).toHaveBeenLastCalledWith('Hmph, give me a second!');
            expect(model.requests).toHaveLength(1);

            vi.advanceTimersByTime(1);
            await chat.execute(createInteraction({ userId: 'nick' }), FAKE_CLIENT);
            expect(model.requests).toHaveLength(2);
        });

        it('does not hold up other users', async () => {
            const model = createModel();
            const chat = chatbot.getData(model);
            await chat.execute(createInteraction({ userId: 'nick' }), FAKE_CLIENT);
            await chat.execute(createInteraction({ userId: 'bob' }), FAKE_CLIENT);
            expect(model.requests).toHaveLength(2);
        });

        it.each([
            ['the environment', '60', undefined],
            ['its option, over the environment', '5', 60],
        ])('takes its length from %s', async (_source, setting, cooldownSeconds) => {
            vi.stubEnv('AI_COOLDOWN_SECONDS', setting);
            const model = createModel();
            const chat = chatbot.getData(model, { cooldownSeconds });
            await chat.execute(createInteraction({ userId: 'nick' }), FAKE_CLIENT);
            vi.advanceTimersByTime(59_999);
            await chat.execute(createInteraction({ userId: 'nick' }), FAKE_CLIENT);
            expect(model.requests).toHaveLength(1);
        });

        it('refuses an invalid length when the command is built', () => {
            vi.stubEnv('AI_COOLDOWN_SECONDS', 'ten');
            expect(() => chatbot.getData(createModel())).toThrow('AI_COOLDOWN_SECONDS');
        });

        it('is not started by a message without text', async () => {
            const model = createModel();
            const chat = chatbot.getData(model);
            const empty = createInteraction({ userId: 'nick', input: null });
            await expect(chat.execute(empty, FAKE_CLIENT)).rejects.toThrow('No input provided');
            await chat.execute(createInteraction({ userId: 'nick' }), FAKE_CLIENT);
            expect(model.requests).toHaveLength(1);
        });
    });

    describe('when the model fails', () => {
        const logError = vi.spyOn(LOGGER.default, 'error');

        afterEach(() => vi.useRealTimers());

        it.each([
            [402, "Hmph! I've talked enough today. Come back later."],
            [429, "Hmph! I've talked enough today. Come back later."],
            [503, "I'm busy right now, baka! Try again in a bit."],
            [500, "S-something went wrong, and it's not my fault! Try again later."],
        ])('replies in character to status %i and logs the full error', async (status, reply) => {
            const error = Object.assign(new Error('prepayment credits are depleted'), { status });
            const model = createModel();
            vi.spyOn(model, 'reply').mockRejectedValue(error);

            const chat = chatbot.getData(model);
            expect(await chat.execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);
            expect(await chat.executeLegacy(createMessage('hello'), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);

            expect(mockRandomFileEmbed.mock.calls).toEqual([[reply], [reply]]);
            expect(logError.mock.calls.map(([logged]) => logged)).toEqual([error, error]);
        });

        it('gives up on a model that takes 30 seconds, cancels its request, and logs it', async () => {
            vi.useFakeTimers();
            const model = createModel();
            const reply = vi.spyOn(model, 'reply').mockReturnValue(new Promise(() => {}));

            void chatbot.getData(model).execute(createInteraction(), FAKE_CLIENT);
            await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

            expect(mockRandomFileEmbed).toHaveBeenCalledExactlyOnceWith(
                'Ugh, I was thinking too hard... Ask me again.'
            );
            expect(logError).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({ message: 'No reply within 30 seconds' }),
                expect.anything()
            );
            expect(reply.mock.calls[0][0].signal!.aborted).toBe(true);
        });

        it.each([
            ['the environment', '60', undefined],
            ['its option, over the environment', '5', 60],
        ])('takes its timeout from %s', async (_source, setting, timeoutSeconds) => {
            vi.useFakeTimers();
            vi.stubEnv('AI_TIMEOUT_SECONDS', setting);
            const model = createModel();
            vi.spyOn(model, 'reply').mockReturnValue(new Promise(() => {}));

            void chatbot.getData(model, { timeoutSeconds }).execute(createInteraction(), FAKE_CLIENT);
            await vi.advanceTimersByTimeAsync(59_999);
            expect(mockRandomFileEmbed).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(1);

            expect(mockRandomFileEmbed).toHaveBeenCalledExactlyOnceWith(
                'Ugh, I was thinking too hard... Ask me again.'
            );
            expect(logError).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({ message: 'No reply within 60 seconds' }),
                expect.anything()
            );
        });

        it.each([0, -1, 900.1, Infinity, NaN])('refuses a timeout of %s seconds', (timeoutSeconds) => {
            expect(() => chatbot.getData(createModel(), { timeoutSeconds })).toThrow(
                `The model timeout (AI_TIMEOUT_SECONDS or timeoutSeconds) must be above 0 and at most 900 seconds, but is ${timeoutSeconds}`
            );
        });

        it('accepts a timeout of 900 seconds', () => {
            expect(() => chatbot.getData(createModel(), { timeoutSeconds: 900 })).not.toThrow();
        });

        it('still replies when the logger cannot start, e.g. without a logs folder', async () => {
            class BrokenLogger {
                constructor() {
                    throw new Error('unable to open database file');
                }
            }
            LOGGER.register('broken', BrokenLogger as any);
            vi.stubEnv('DEFAULT_LOGGER', 'broken');
            vi.spyOn(console, 'warn').mockReturnValue();
            const logToConsole = vi.spyOn(console, 'error').mockReturnValue();
            const error = new Error('model failed');
            const model = createModel();
            vi.spyOn(model, 'reply').mockRejectedValue(error);

            expect(await chatbot.getData(model).execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);
            expect(logToConsole).toHaveBeenCalledExactlyOnceWith(expect.any(String), error);
        });
    });

    describe('pictures', () => {
        const logError = vi.spyOn(LOGGER.default, 'error');
        const warn = vi.spyOn(console, 'warn').mockReturnValue();
        const IMAGE: FoundImage = {
            data: Buffer.from('picture'),
            filename: 'found.png',
            sourceUrl: 'https://safebooru.org/1',
        };

        it('shows the reply with a picture and its source', async () => {
            const imageProvider = createImageProvider(IMAGE);
            const chat = chatbot.getData(createModel(), { imageSearch: 'tsundere', imageProvider });

            const { embeds, files } = (await chat.execute(createInteraction(), FAKE_CLIENT)) as any;

            expect(imageProvider.find).toHaveBeenCalledExactlyOnceWith({
                searchTerm: 'tsundere',
                reply: 'reply 1',
                signal: expect.any(AbortSignal),
            });
            expect(embeds[0].toJSON()).toEqual({
                description: '### reply 1',
                thumbnail: { url: 'attachment://found.png' },
                footer: {
                    text: expect.stringMatching(
                        /^Text is AI generated\. feedback: \S+\nsource: https:\/\/safebooru\.org\/1$/
                    ),
                    icon_url: 'https://example.com/avatar.png',
                },
            });
            expect(files[0].name).toBe('found.png');
            expect(files[0].attachment.toString()).toBe('picture');
            expect(mockRandomFileEmbed).not.toHaveBeenCalled();
            expect(warn).not.toHaveBeenCalled();
        });

        it.each([
            ['the environment', 'tsundere', undefined],
            ['its option, over the environment', 'angry', 'tsundere'],
        ])('takes the search term from %s', async (_source, setting, imageSearch) => {
            vi.stubEnv('AI_IMAGE_SEARCH', setting);
            const imageProvider = createImageProvider(IMAGE);
            const chat = chatbot.getData(createModel(), { imageSearch, imageProvider });
            await chat.execute(createInteraction(), FAKE_CLIENT);
            expect(imageProvider.find).toHaveBeenCalledExactlyOnceWith({
                searchTerm: 'tsundere',
                reply: 'reply 1',
                signal: expect.any(AbortSignal),
            });
        });

        it('warns when it is built without a search term, and shows bundled pictures', async () => {
            vi.stubEnv('AI_IMAGE_SEARCH', '');
            const chat = chatbot.getData(createModel());
            expect(warn).toHaveBeenCalledExactlyOnceWith(
                'AI_IMAGE_SEARCH (or imageSearch) is not set, so chat replies will show bundled pictures.'
            );
            expect(await chat.execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);
            expect(mockRandomFileEmbed).toHaveBeenCalledExactlyOnceWith('reply 1');
        });

        it('does not need a search term when it is given a provider', async () => {
            const imageProvider = createImageProvider(IMAGE);
            await chatbot.getData(createModel(), { imageProvider }).execute(createInteraction(), FAKE_CLIENT);
            expect(imageProvider.find.mock.calls[0][0].searchTerm).toBeUndefined();
            expect(mockRandomFileEmbed).not.toHaveBeenCalled();
            expect(warn).not.toHaveBeenCalled();
        });

        it('logs it when a provider without a search term finds nothing', async () => {
            const imageProvider = { find: async () => null };
            await chatbot.getData(createModel(), { imageProvider }).execute(createInteraction(), FAKE_CLIENT);
            expect(logError).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({ message: 'No picture found (search term: none)' }),
                expect.anything()
            );
        });

        it('generates pictures with Gemini when chosen, and says so', async () => {
            vi.stubEnv('AI_IMAGE_PROVIDER', 'gemini');
            vi.stubEnv('GOOGLEAI_API_KEY', 'key');
            const inlineData = { mimeType: 'image/png', data: btoa('picture') };
            server.use(http.post(GEMINI_IMAGE_URL, () => HttpResponse.json(geminiReply([{ inlineData }]))));

            const { embeds, files } = (await chatbot
                .getData(createModel())
                .execute(createInteraction(), FAKE_CLIENT)) as any;

            expect(files[0].attachment.toString()).toBe('picture');
            expect(embeds[0].toJSON().footer.text).toMatch(/^Images and text are AI generated/);
            expect(embeds[0].toJSON().footer.text).not.toContain('source:');
            expect(warn).not.toHaveBeenCalled();
        });

        it('refuses an unknown provider', () => {
            vi.stubEnv('AI_IMAGE_PROVIDER', 'nonsense');
            expect(() => chatbot.getData(createModel())).toThrow(
                'AI_IMAGE_PROVIDER must be booru or gemini, but is "nonsense"'
            );
        });

        it('searches a booru by default, and refuses a bad search term when it is built', () => {
            expect(() => chatbot.getData(createModel(), { imageSearch: 'rating:explicit' })).toThrow(
                'The image search term (AI_IMAGE_SEARCH or imageSearch) must be booru tags'
            );
        });

        it('lets other providers use any search term', () => {
            const imageProvider = createImageProvider(IMAGE);
            expect(() => chatbot.getData(createModel(), { imageSearch: 'a cat: angry', imageProvider })).not.toThrow();
        });

        it.each([
            ['the search fails', async () => Promise.reject(new Error('site is down')), 'site is down'],
            ['nothing is found', async () => null, 'No picture found (search term: tsundere)'],
            [
                'the picture is too large for Discord',
                async () => ({ ...IMAGE, data: Buffer.alloc(10 * 1024 * 1024 + 1) }),
                'The picture is too large for Discord',
            ],
        ])('logs it and shows a bundled picture when %s', async (_reason, find, message) => {
            const chat = chatbot.getData(createModel(), { imageSearch: 'tsundere', imageProvider: { find } });

            expect(await chat.execute(createInteraction(), FAKE_CLIENT)).toBe(RANDOM_FILE_PAYLOAD);

            expect(mockRandomFileEmbed).toHaveBeenCalledExactlyOnceWith('reply 1');
            expect(logError).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message }), expect.anything());
        });

        it('accepts a picture of exactly 10 MiB', async () => {
            const imageProvider = createImageProvider({ ...IMAGE, data: Buffer.alloc(10 * 1024 * 1024) });
            const chat = chatbot.getData(createModel(), { imageSearch: 'tsundere', imageProvider });
            await chat.execute(createInteraction(), FAKE_CLIENT);
            expect(mockRandomFileEmbed).not.toHaveBeenCalled();
        });

        it('shows a bundled picture when the search takes longer than the timeout', async () => {
            vi.useFakeTimers();
            const imageProvider = { find: () => new Promise<null>(() => {}) };
            const options = { imageSearch: 'tsundere', imageProvider, timeoutSeconds: 5 };
            void chatbot.getData(createModel(), options).execute(createInteraction(), FAKE_CLIENT);
            await vi.advanceTimersByTimeAsync(5_000);
            vi.useRealTimers();
            expect(mockRandomFileEmbed).toHaveBeenCalledExactlyOnceWith('reply 1');
        });

        it('does not search when the model fails', async () => {
            const imageProvider = createImageProvider(IMAGE);
            const model = createModel();
            vi.spyOn(model, 'reply').mockRejectedValue(new Error('model failed'));
            const chat = chatbot.getData(model, { imageSearch: 'tsundere', imageProvider });
            await chat.execute(createInteraction(), FAKE_CLIENT);
            expect(imageProvider.find).not.toHaveBeenCalled();
        });
    });
});

/** records its requests and answers them with "reply 1", "reply 2", ... */
function createModel() {
    const requests: ChatRequest[] = [];
    return {
        name: 'Fake Model',
        requests,
        async reply(request) {
            requests.push(request);
            return `reply ${requests.length}`;
        },
    } satisfies AiModel & { requests: ChatRequest[] };
}

function createImageProvider(image: FoundImage) {
    return { find: vi.fn(async (_request: ImageRequest) => image) } satisfies ImageProvider;
}

function createInteraction({
    input = 'hello',
    guildId = SERVER_ID,
    channelId = CHANNEL_ID,
    member = createMember(),
    channel = createChannel(),
    userId = randomUUID(),
    guild = { members: { fetch: async () => member } },
}: InteractionOptions = {}) {
    return {
        id: 'interaction_id',
        options: { getString: () => input },
        user: { id: userId },
        guildId,
        channelId,
        channel,
        guild,
    } as unknown as ChatInputCommandInteraction;
}

/** a real member, so that discord.js picks the name */
function createMember({
    nick = 'Nick',
    global_name = null,
}: { nick?: string | null; global_name?: string | null } = {}) {
    const user = { id: BOB_ID, username: 'user_name', global_name };
    return Reflect.construct(GuildMember, [
        new Client({ intents: [] }),
        { user, nick },
        { id: SERVER_ID },
    ]) as GuildMember;
}

function createMessage(
    content: string,
    member: object = createMember(),
    channelId = CHANNEL_ID,
    userId: string = randomUUID()
) {
    return {
        id: 'message_id',
        content,
        author: { id: userId },
        channelId,
        channel: createChannel(),
        guild: { id: SERVER_ID, members: { fetch: async () => member } },
    } as unknown as Message;
}

/** like Discord's caches, users are only known once fetched */
function createChannel() {
    return {
        type: ChannelType.GuildText,
        guild: {
            members: createCache({ [BOT_ID]: { displayName: 'BongBot' }, [BOB_ID]: { displayName: 'Bob' } }),
            roles: { cache: new Map([[ROLE_ID, { name: 'Mods' }]]) },
        },
        client: {
            users: createCache({ [STRANGER_ID]: { displayName: 'Stranger' } }),
            channels: { cache: new Map([[OTHER_CHANNEL_ID, { name: 'general' }]]) },
        },
    };
}

function createCache(known: Record<string, { displayName: string }>) {
    const cache = new Map<string, { displayName: string }>();
    return {
        cache,
        async fetch(id: string) {
            if (!known[id]) throw new Error('Unknown');
            cache.set(id, known[id]);
        },
    };
}

interface InteractionOptions {
    input?: string | null;
    guildId?: string;
    /** null when the app is installed for the user, but the bot is not in the server */
    guild?: object | null;
    channelId?: string;
    userId?: string;
    channel?: ReturnType<typeof createChannel> | null;
    member?: object;
}
