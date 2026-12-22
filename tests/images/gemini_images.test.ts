import { vi, describe, it, expect, beforeEach } from 'vitest';
import { delay, http, HttpResponse } from 'msw';
import { createGeminiImages, geminiImages } from '../../src/images/gemini_images.js';
import { GEMINI_IMAGE_URL, geminiReply, server } from '../mocks/server.js';

const REQUEST = { reply: 'baka!', signal: new AbortController().signal };

describe('geminiImages', () => {
    beforeEach(() => {
        vi.stubEnv('GOOGLEAI_API_KEY', 'env_key');
        vi.stubEnv('GOOGLEAI_IMAGE_MODEL', undefined);
    });

    it.each([
        ['image/png', 'picture.png'],
        ['image/jpeg', 'picture.jpeg'],
    ])('generates a %s picture that matches the reply', async (mimeType, filename) => {
        const requests = captureGemini(GEMINI_IMAGE_URL, mimeType);
        expect(await geminiImages.find(REQUEST)).toEqual({
            data: Buffer.from('picture'),
            filename,
            aiGenerated: true,
        });
        expect(requests[0].apiKey).toBe('env_key');
        expect(requests[0].body.contents[0].parts[0].text).toContain('text response: baka!');
    });

    it('prefers its own options to the environment', async () => {
        const requests = captureGemini(GEMINI_IMAGE_URL.replace('gemini-3.1-flash-image', 'own-model'));
        await createGeminiImages({ apiKey: 'own_key', model: 'own-model' }).find(REQUEST);
        expect(requests[0].apiKey).toBe('own_key');
    });

    it("draws the developer's own character, but still suits the reply and stays square", async () => {
        const requests = captureGemini(GEMINI_IMAGE_URL);
        await createGeminiImages({ description: 'A pirate with a parrot.' }).find(REQUEST);
        await geminiImages.find(REQUEST);

        const [own, standard] = requests.map(({ body }) => body.contents[0].parts[0].text);
        expect(own).toMatch(/^A pirate with a parrot\./);
        expect(own).not.toMatch(/tsundere/i);
        expect(standard).toMatch(/tsundere/i);
        for (const prompt of [own, standard]) {
            expect(prompt).toContain('text response: baka!');
            expect(prompt).toContain('1:1 aspect ratio');
        }
    });

    it('throws when the API key is missing', async () => {
        vi.stubEnv('GOOGLEAI_API_KEY', undefined);
        await expect(geminiImages.find(REQUEST)).rejects.toThrow('Google API key not set');
    });

    it('throws when no image is returned', async () => {
        server.use(http.post(GEMINI_IMAGE_URL, () => HttpResponse.json(geminiReply([{ text: 'no image' }]))));
        await expect(geminiImages.find(REQUEST)).rejects.toThrow('Image generation failed, no image returned.');
    });

    it('throws when the API call fails', async () => {
        server.use(http.post(GEMINI_IMAGE_URL, () => new HttpResponse(null, { status: 500 })));
        await expect(geminiImages.find(REQUEST)).rejects.toThrow('500');
    });

    it('stops waiting when the request is cancelled', async () => {
        server.use(
            http.post(GEMINI_IMAGE_URL, async () => {
                await delay('infinite');
            })
        );
        await expect(geminiImages.find({ ...REQUEST, signal: AbortSignal.timeout(20) })).rejects.toThrow(/abort/i);
    }, 1_000);
});

function captureGemini(url: string, mimeType = 'image/png') {
    const requests: { apiKey: string | null; body: any }[] = [];
    server.use(
        http.post(url, async ({ request }) => {
            requests.push({ apiKey: request.headers.get('x-goog-api-key'), body: await request.json() });
            return HttpResponse.json(geminiReply([{ inlineData: { mimeType, data: btoa('picture') } }]));
        })
    );
    return requests;
}
