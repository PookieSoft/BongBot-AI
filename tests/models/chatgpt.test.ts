import { describe, it, expect, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import config from '@pookiesoft/bongbot-core';
import { chatgpt, createChatGpt } from '../../src/models/chatgpt.js';
import { OPENAI_URL, REQUEST, server } from '../mocks/server.js';

describe('chatgpt', () => {
    beforeEach(() => {
        Object.assign(config.apis.openai, { apikey: 'env_key', model: 'env-model' });
    });

    it('has a name', () => {
        expect(chatgpt.name).toBe('ChatGPT');
    });

    it('sends the context, history and message, and returns the reply', async () => {
        const requests = captureOpenAI();

        expect(await chatgpt.reply(REQUEST)).toBe('openai response');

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

    it('throws when the API key is missing', async () => {
        config.apis.openai.apikey = null;
        await expect(chatgpt.reply(REQUEST)).rejects.toThrow('OpenAI API key not set');
    });

    it('throws when the API call fails', async () => {
        server.use(http.post(OPENAI_URL, () => new HttpResponse('broken', { status: 500 })));
        await expect(chatgpt.reply(REQUEST)).rejects.toThrow('Network response was not ok: 500');
    });

    it('throws when the reply has no text', async () => {
        server.use(http.post(OPENAI_URL, () => HttpResponse.json({ choices: [{ message: { content: null } }] })));
        await expect(chatgpt.reply(REQUEST)).rejects.toThrow('No response from AI');
    });
});

function captureOpenAI() {
    const requests: { authorization: string | null; body: any }[] = [];
    server.use(
        http.post(OPENAI_URL, async ({ request }) => {
            requests.push({ authorization: request.headers.get('authorization'), body: await request.json() });
            return HttpResponse.json({ choices: [{ message: { content: 'openai response' } }] });
        })
    );
    return requests;
}
