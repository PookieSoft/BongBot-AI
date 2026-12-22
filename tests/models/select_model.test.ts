import { vi, describe, it, expect, beforeEach } from 'vitest';
import { chatgpt } from '../../src/models/chatgpt.js';
import { gemini } from '../../src/models/gemini.js';
import { selectModel } from '../../src/models/select_model.js';
import { REQUEST } from '../mocks/server.js';

describe('selectModel', () => {
    beforeEach(() => {
        vi.stubEnv('OPENAI_ACTIVE', 'false');
        vi.stubEnv('OPENAI_API_KEY', 'openai_key');
        vi.stubEnv('GOOGLEAI_ACTIVE', 'false');
        vi.stubEnv('GOOGLEAI_API_KEY', 'google_key');
    });

    it('selects ChatGPT when OpenAI is active', () => {
        vi.stubEnv('OPENAI_ACTIVE', 'true');
        expect(selectModel()).toBe(chatgpt);
    });

    it('selects Gemini when Google AI is active', () => {
        vi.stubEnv('GOOGLEAI_ACTIVE', 'true');
        expect(selectModel()).toBe(gemini);
    });

    it('prefers ChatGPT when both are active', () => {
        vi.stubEnv('OPENAI_ACTIVE', 'true');
        vi.stubEnv('GOOGLEAI_ACTIVE', 'true');
        expect(selectModel()).toBe(chatgpt);
    });

    it('throws when the settings are invalid', () => {
        vi.stubEnv('OPENAI_ACTIVE', 'yes');
        expect(() => selectModel()).toThrow('OPENAI_ACTIVE must be true or false');
    });

    it('selects a model that says no AI service is active when neither is', async () => {
        expect(await selectModel().reply(REQUEST)).toBe(
            'Hmph! Why are you trying to talk to me when no AI service is active?'
        );
    });
});
