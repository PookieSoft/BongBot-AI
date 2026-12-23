import { vi, describe, it, expect, beforeEach } from 'vitest';
import { delay, http, HttpResponse } from 'msw';
import { createGemini, gemini } from '../../src/models/gemini.js';
import { GEMINI_TEXT_URL, REQUEST, geminiReply, server } from '../mocks/server.js';

describe('gemini', () => {
    beforeEach(() => {
        vi.stubEnv('GOOGLEAI_API_KEY', 'env_key');
        vi.stubEnv('GOOGLEAI_MODEL', 'env-model');
    });

    it('has a name', () => {
        expect(gemini.name).toBe('Google Gemini');
    });

    it('sends the context, history and message, and returns the reply', async () => {
        const requests = captureGemini(modelUrl('env-model'));

        expect(await gemini.reply(REQUEST)).toEqual({
            text: 'gemini response',
            model: 'env-model',
            tokens: 42,
        });

        expect(requests).toHaveLength(1);
        expect(requests[0].apiKey).toBe('env_key');
        expect(JSON.stringify(requests[0].body.systemInstruction)).toContain('be nice');
        expect(requests[0].body.generationConfig).toEqual({ maxOutputTokens: 2000 });
        expect(requests[0].body.contents).toEqual([
            { role: 'user', parts: [{ text: 'Nick: first' }] },
            { role: 'model', parts: [{ text: 'reply' }] },
            { role: 'user', parts: [{ text: 'Nick: second' }] },
        ]);
    });

    it('prefers its own options to the environment', async () => {
        const requests = captureGemini(modelUrl('own-model'));
        await createGemini({ apiKey: 'own_key', model: 'own-model' }).reply(REQUEST);
        expect(requests[0].apiKey).toBe('own_key');
    });

    it('throws when the API key is missing', async () => {
        vi.stubEnv('GOOGLEAI_API_KEY', undefined);
        await expect(gemini.reply(REQUEST)).rejects.toThrow('Google API key not set');
    });

    it('throws when the API call fails', async () => {
        server.use(http.post(modelUrl('env-model'), () => new HttpResponse(null, { status: 503 })));
        await expect(gemini.reply(REQUEST)).rejects.toMatchObject({ status: 503 });
    });

    it('stops waiting when the request is cancelled', async () => {
        server.use(
            http.post(modelUrl('env-model'), async () => {
                await delay('infinite');
            })
        );
        await expect(gemini.reply({ ...REQUEST, signal: AbortSignal.timeout(20) })).rejects.toThrow(/abort/i);
    }, 1_000);

    it('throws when Google blocks the prompt', async () => {
        const blocked = { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } };
        server.use(http.post(modelUrl('env-model'), () => HttpResponse.json(blocked)));
        await expect(gemini.reply(REQUEST)).rejects.toThrow();
    });

    it('throws when the reply has no text', async () => {
        server.use(http.post(modelUrl('env-model'), () => HttpResponse.json(geminiReply([{ text: '' }]))));
        await expect(gemini.reply(REQUEST)).rejects.toThrow('No response from AI - potentially malicious prompt?');
    });
});

function modelUrl(model: string) {
    return GEMINI_TEXT_URL.replace('gemini-3.1-flash-lite', model);
}

function captureGemini(url: string) {
    const requests: { apiKey: string | null; body: any }[] = [];
    server.use(
        http.post(url, async ({ request }) => {
            requests.push({ apiKey: request.headers.get('x-goog-api-key'), body: await request.json() });
            return HttpResponse.json({
                ...geminiReply([{ text: 'gemini response' }]),
                usageMetadata: { totalTokenCount: 42 },
            });
        })
    );
    return requests;
}
