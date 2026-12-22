import { vi, describe, it, expect, beforeEach } from 'vitest';
import { chatgpt } from '../../src/models/chatgpt.js';
import { gemini } from '../../src/models/gemini.js';
import { generateGeminiImage } from '../../src/models/gemini_image.js';
import { selectModel } from '../../src/models/select_model.js';
import { REQUEST } from '../mocks/server.js';

describe('selectModel', () => {
    beforeEach(() => {
        vi.stubEnv('OPENAI_ACTIVE', 'false');
        vi.stubEnv('OPENAI_API_KEY', 'openai_key');
        vi.stubEnv('GOOGLEAI_ACTIVE', 'false');
        vi.stubEnv('GOOGLEAI_API_KEY', 'google_key');
    });

    it('selects ChatGPT, without images, when OpenAI is active', () => {
        vi.stubEnv('OPENAI_ACTIVE', 'true');
        expect(selectModel()).toEqual({ model: chatgpt });
    });

    it('selects Gemini with generated images when Google AI is active', () => {
        vi.stubEnv('GOOGLEAI_ACTIVE', 'true');
        expect(selectModel()).toEqual({ model: gemini, generateImage: generateGeminiImage });
    });

    it('prefers ChatGPT when both are active', () => {
        vi.stubEnv('OPENAI_ACTIVE', 'true');
        vi.stubEnv('GOOGLEAI_ACTIVE', 'true');
        expect(selectModel().model).toBe(chatgpt);
    });

    it('throws when the settings are invalid', () => {
        vi.stubEnv('OPENAI_ACTIVE', 'yes');
        expect(() => selectModel()).toThrow('OPENAI_ACTIVE must be true or false');
    });

    it('selects a model that says no AI service is active when neither is', async () => {
        expect(await selectModel().model.reply(REQUEST)).toBe(
            'Hmph! Why are you trying to talk to me when no AI service is active?'
        );
    });
});
