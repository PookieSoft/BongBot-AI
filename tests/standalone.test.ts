import { vi, describe, it, expect, beforeAll, beforeEach } from 'vitest';

const BOT_USER_ID = '123';
const THINKING_MESSAGE = { content: 'BongBot is thinking...', allowedMentions: { repliedUser: false } };
const ERROR_PAYLOAD = { content: 'mock-unknown-error', isError: true };

const mockOn = vi.fn();
const mockLogError = vi.fn();
const mockExecuteLegacy = vi.fn<(...args: any[]) => Promise<any>>();
const mockClose = vi.fn();
const mockDestroy = vi.fn<() => Promise<void>>();
const FAKE_BOT = {
    user: { id: BOT_USER_ID },
    on: mockOn,
    destroy: mockDestroy,
    logger: { error: mockLogError },
    commands: new Map([['chat', { executeLegacy: mockExecuteLegacy, close: mockClose }]]),
};
const mockBasicStart = vi.fn<(...args: any[]) => Promise<any>>().mockResolvedValue(FAKE_BOT);
const mockBuildUnknownError = vi.fn<(...args: any[]) => Promise<any>>().mockResolvedValue(ERROR_PAYLOAD);
const mockBuildCommands = vi.fn();

vi.doMock('@pookiesoft/bongbot-core', () => ({
    basicStart: mockBasicStart,
    buildUnknownError: mockBuildUnknownError,
}));
vi.doMock('../src/commands/build_commands.js', () => ({ default: mockBuildCommands }));

describe('standalone (AI bot entry point)', () => {
    let handleMessage: (message: any) => Promise<any>;

    const onSignal = vi.spyOn(process, 'once').mockReturnThis();

    beforeAll(async () => {
        await import('../src/standalone.js');
        handleMessage = mockOn.mock.calls.find(([event]) => event === 'messageCreate')?.[1];
    });

    beforeEach(() => {
        mockExecuteLegacy.mockReset();
        mockBuildUnknownError.mockClear();
        mockLogError.mockClear();
    });

    it('starts the bot with the chat command', () => {
        expect(mockBasicStart).toHaveBeenCalledExactlyOnceWith('PookieSoft', 'BongBot-AI', mockBuildCommands);
    });

    it.each([
        ['from other bots', { author: { bot: true } }],
        ['that do not mention the bot', { mentions: { users: new Map() } }],
    ])('ignores messages %s', async (_description, overrides) => {
        const message = createMessage(overrides);
        await handleMessage(message);
        expect(message.reply).not.toHaveBeenCalled();
        expect(mockExecuteLegacy).not.toHaveBeenCalled();
    });

    it.each([`<@${BOT_USER_ID}>`, ` <@!${BOT_USER_ID}> `])(
        'asks for text when the message is only "%s"',
        async (content) => {
            const message = createMessage({ content });
            await handleMessage(message);
            expect(message.reply).toHaveBeenCalledExactlyOnceWith('You need to say something when you mention me.');
            expect(mockExecuteLegacy).not.toHaveBeenCalled();
        }
    );

    it('shows a thinking message, then replaces it with the chat response', async () => {
        const thinking = { delete: vi.fn() };
        const message = createMessage();
        message.reply.mockResolvedValueOnce(thinking);
        mockExecuteLegacy.mockResolvedValueOnce({ embeds: ['chat-embed'] });

        await handleMessage(message);

        expect(message.reply).toHaveBeenNthCalledWith(1, THINKING_MESSAGE);
        expect(mockExecuteLegacy).toHaveBeenCalledWith(message, FAKE_BOT);
        expect(thinking.delete).toHaveBeenCalledOnce();
        expect(message.reply).toHaveBeenNthCalledWith(2, { embeds: ['chat-embed'] });
    });

    it('replaces the thinking message with an error embed when chat fails', async () => {
        const thinking = { delete: vi.fn() };
        const message = createMessage();
        const error = new Error('boom');
        message.reply.mockResolvedValueOnce(thinking);
        mockExecuteLegacy.mockRejectedValueOnce(error);

        await handleMessage(message);

        expect(mockBuildUnknownError).toHaveBeenCalledWith(error);
        expect(thinking.delete).toHaveBeenCalledOnce();
        expect(message.reply).toHaveBeenLastCalledWith(ERROR_PAYLOAD);
    });

    it('still reports the error when the thinking message could not be sent', async () => {
        const message = createMessage();
        const error = new Error('reply failed');
        message.reply.mockRejectedValueOnce(error);

        await handleMessage(message);

        expect(mockBuildUnknownError).toHaveBeenCalledWith(error);
        expect(message.reply).toHaveBeenLastCalledWith(ERROR_PAYLOAD);
    });

    describe.each(['SIGINT', 'SIGTERM'])('on %s', (signal) => {
        const steps: unknown[] = [];

        beforeEach(() => {
            steps.length = 0;
            mockDestroy.mockReset().mockImplementation(async () => void steps.push('disconnected'));
            mockClose.mockReset().mockImplementation(() => steps.push('closed'));
            vi.spyOn(process, 'exit').mockImplementation((code) => steps.push(`exit ${code}`) as never);
        });

        it('disconnects from Discord, closes the chat history, then exits', async () => {
            await stop(signal);
            expect(steps).toEqual(['disconnected', 'closed', 'exit 0']);
        });

        it('still closes the history and exits when it cannot disconnect', async () => {
            const error = new Error('socket hang up');
            mockDestroy.mockRejectedValue(error);
            await stop(signal);
            expect(steps).toEqual(['closed', 'exit 0']);
            expect(mockLogError).toHaveBeenCalledExactlyOnceWith(error);
        });

        async function stop(name: string) {
            const listener = onSignal.mock.calls.find(([event]) => event === name)?.[1] as () => Promise<void>;
            await listener();
        }
    });

    describe('when Discord rejects a call', () => {
        const error = new Error('Unknown Message');

        it('logs a failed hint', async () => {
            const message = createMessage({ content: `<@${BOT_USER_ID}>` });
            message.reply.mockRejectedValueOnce(error);
            await expect(handleMessage(message)).resolves.toBeUndefined();
            expect(mockLogError).toHaveBeenCalledExactlyOnceWith(error);
        });

        it('still sends the answer when the thinking message is already gone', async () => {
            const message = createMessage();
            message.reply.mockResolvedValueOnce({ delete: vi.fn().mockRejectedValue(error) });
            mockExecuteLegacy.mockResolvedValueOnce({ embeds: ['chat-embed'] });

            await expect(handleMessage(message)).resolves.toBeUndefined();

            expect(message.reply).toHaveBeenLastCalledWith({ embeds: ['chat-embed'] });
            expect(mockLogError).toHaveBeenCalledExactlyOnceWith(error);
        });

        it('logs a failed answer', async () => {
            const message = createMessage();
            message.reply.mockResolvedValueOnce({ delete: vi.fn().mockResolvedValue(undefined) });
            message.reply.mockRejectedValueOnce(error);
            await expect(handleMessage(message)).resolves.toBeUndefined();
            expect(mockLogError).toHaveBeenCalledExactlyOnceWith(error);
        });
    });
});

function createMessage(overrides: object = {}) {
    return {
        author: { bot: false },
        mentions: { users: new Map([[BOT_USER_ID, {}]]) },
        content: `<@${BOT_USER_ID}> hello`,
        reply: vi.fn<(...args: any[]) => Promise<any>>(),
        ...overrides,
    };
}
