import { vi, describe, it, expect, beforeEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { generateGeminiImage } from '../../src/models/gemini_image.js';
import { GEMINI_IMAGE_URL, geminiReply, server } from '../mocks/server.js';

describe('generateGeminiImage', () => {
    beforeEach(() => {
        vi.stubEnv('GOOGLEAI_API_KEY', 'env_key');
        vi.stubEnv('GOOGLEAI_IMAGE_MODEL', undefined);
    });

    it('returns an image that matches the reply', async () => {
        const bodies: any[] = [];
        server.use(
            http.post(GEMINI_IMAGE_URL, async ({ request }) => {
                bodies.push(await request.json());
                return HttpResponse.json(
                    geminiReply([{ inlineData: { mimeType: 'image/png', data: btoa('picture') } }])
                );
            })
        );

        expect((await generateGeminiImage('baka!')).toString()).toBe('picture');
        expect(bodies[0].contents[0].parts[0].text).toContain('text response: baka!');
    });

    it('throws when no image is returned', async () => {
        server.use(http.post(GEMINI_IMAGE_URL, () => HttpResponse.json(geminiReply([{ text: 'no image' }]))));
        await expect(generateGeminiImage('baka!')).rejects.toThrow('Image generation failed, no image returned.');
    });

    it('throws when the API call fails', async () => {
        server.use(http.post(GEMINI_IMAGE_URL, () => new HttpResponse(null, { status: 500 })));
        await expect(generateGeminiImage('baka!')).rejects.toThrow('500');
    });
});
