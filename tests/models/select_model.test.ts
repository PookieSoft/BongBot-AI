import { describe, it, expect, beforeEach } from 'vitest';
import config from '@pookiesoft/bongbot-core';
import { chatgpt } from '../../src/models/chatgpt.js';
import { gemini } from '../../src/models/gemini.js';
import { generateGeminiImage } from '../../src/models/gemini_image.js';
import { selectModel } from '../../src/models/select_model.js';
import { REQUEST } from '../mocks/server.js';

const { openai, googleai } = config.apis;

describe('selectModel', () => {
    beforeEach(() => {
        openai.active = false;
        googleai.active = false;
    });

    it('selects ChatGPT, without images, when OpenAI is active', () => {
        openai.active = true;
        expect(selectModel()).toEqual({ model: chatgpt });
    });

    it('selects Gemini with generated images when Google AI is active', () => {
        googleai.active = true;
        expect(selectModel()).toEqual({ model: gemini, generateImage: generateGeminiImage });
    });

    it('prefers ChatGPT when both are active', () => {
        openai.active = true;
        googleai.active = true;
        expect(selectModel().model).toBe(chatgpt);
    });

    it('selects a model that says no AI service is active when neither is', async () => {
        expect(await selectModel().model.reply(REQUEST)).toBe(
            'Hmph! Why are you trying to talk to me when no AI service is active?'
        );
    });
});
