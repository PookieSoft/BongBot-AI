import { vi, describe, it, expect, beforeEach } from 'vitest';
import { delay, http, HttpResponse } from 'msw';
import { chatgpt, createChatGpt } from '../../src/models/chatgpt.js';
import { OPENAI_URL, REQUEST, server } from '../mocks/server.js';

describe('chatgpt', () => {
    beforeEach(() => {
        vi.stubEnv('OPENAI_API_KEY', 'env_key');
        vi.stubEnv('OPENAI_MODEL', 'env-model');
        vi.stubEnv('OPENAI_URL', undefined);
    });

    it('has a name', () => {
        expect(chatgpt.name).toBe('ChatGPT');
    });

    it('sends the context, history and message, and returns the reply', async () => {
        const requests = captureOpenAI();

        expect(await chatgpt.reply(REQUEST)).toEqual({ text: 'openai response', model: 'env-model', tokens: 42 });

        expect(requests).toEqual([
            {
                authorization: 'Bearer env_key',
                body: {
                    model: 'env-model',
                    messages: [
                        { role: 'system', content: 'be nice' },
                        { role: 'user', content: 'Nick: first' },
                        { role: 'assistant', content: 'reply' },
                        { role: 'user', content: 'Nick: second' },
                    ],
                },
            },
        ]);
    });

    it('prefers its own options to the environment', async () => {
        const requests = captureOpenAI();
        await createChatGpt({ apiKey: 'own_key', model: 'own-model' }).reply(REQUEST);
        expect(requests[0].authorization).toBe('Bearer own_key');
        expect(requests[0].body.model).toBe('own-model');
    });

    it.each(['http://localhost:11434', 'http://localhost:11434/'])('sends requests to %s when set', async (url) => {
        vi.stubEnv('OPENAI_URL', url);
        const requests = captureOpenAI('http://localhost:11434/v1/chat/completions');
        await chatgpt.reply(REQUEST);
        expect(requests).toHaveLength(1);
    });

    it('prefers its own URL to the environment', async () => {
        vi.stubEnv('OPENAI_URL', 'http://localhost:11434');
        const requests = captureOpenAI('https://ai.example.com/api/v1/chat/completions');
        await createChatGpt({ url: 'https://ai.example.com/api' }).reply(REQUEST);
        expect(requests).toHaveLength(1);
    });

    it('leaves out the tokens when the service does not count them', async () => {
        server.use(http.post(OPENAI_URL, () => HttpResponse.json({ choices: [{ message: { content: 'hi' } }] })));
        expect(await chatgpt.reply(REQUEST)).toEqual({ text: 'hi', model: 'env-model' });
    });

    it('throws when the API key is missing', async () => {
        vi.stubEnv('OPENAI_API_KEY', undefined);
        await expect(chatgpt.reply(REQUEST)).rejects.toThrow('OpenAI API key not set');
    });

    it('throws when the API call fails', async () => {
        server.use(http.post(OPENAI_URL, () => new HttpResponse('broken', { status: 500 })));
        await expect(chatgpt.reply(REQUEST)).rejects.toThrow('Network response was not ok: 500');
    });

    it('gives its error the HTTP status', async () => {
        server.use(http.post(OPENAI_URL, () => new HttpResponse('no credit', { status: 429 })));
        await expect(chatgpt.reply(REQUEST)).rejects.toMatchObject({ status: 429 });
    });

    it('passes on a network failure, which has no status', async () => {
        server.use(http.post(OPENAI_URL, () => HttpResponse.error()));
        const error = await chatgpt.reply(REQUEST).catch((error) => error);
        expect(error).toBeInstanceOf(TypeError);
        expect(error).not.toHaveProperty('status');
    });

    it('stops waiting when the request is cancelled', async () => {
        server.use(
            http.post(OPENAI_URL, async () => {
                await delay('infinite');
            })
        );
        const reply = chatgpt.reply({ ...REQUEST, signal: AbortSignal.timeout(20) });
        await expect(reply).rejects.toMatchObject({ name: 'TimeoutError' });
    }, 1_000);

    it('throws when the reply has no text', async () => {
        server.use(http.post(OPENAI_URL, () => HttpResponse.json({ choices: [{ message: { content: null } }] })));
        await expect(chatgpt.reply(REQUEST)).rejects.toThrow('No response from AI');
    });
});

function captureOpenAI(url = OPENAI_URL) {
    const requests: { authorization: string | null; body: any }[] = [];
    server.use(
        http.post(url, async ({ request }) => {
            requests.push({ authorization: request.headers.get('authorization'), body: await request.json() });
            return HttpResponse.json({
                choices: [{ message: { content: 'openai response' } }],
                usage: { total_tokens: 42 },
            });
        })
    );
    return requests;
}
