import { GoogleGenerativeAI } from '@google/generative-ai';
import config from '@pookiesoft/bongbot-core';
import type { AiModel } from './types.js';

const MAX_OUTPUT_TOKENS = 2000;

export const gemini = createGemini();

export function createGemini({ apiKey, model }: GeminiOptions = {}): AiModel {
    return {
        name: 'Google Gemini',
        async reply({ context, history, message }) {
            const { googleai } = config.apis;
            const key = apiKey ?? googleai.apikey;
            if (!key) throw new Error('Google API key not set');
            const textModel = new GoogleGenerativeAI(key).getGenerativeModel({
                model: model ?? googleai.model,
                systemInstruction: context,
            });
            const chat = textModel.startChat({
                history: history.map(({ role, content }) => ({
                    role: role === 'assistant' ? 'model' : 'user',
                    parts: [{ text: content }],
                })),
                generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
            });
            const text = (await chat.sendMessage(message.content)).response.text();
            if (!text) throw new Error('No response from AI - potentially malicious prompt?');
            return text;
        },
    };
}

export interface GeminiOptions {
    /** defaults to GOOGLEAI_API_KEY */
    apiKey?: string;
    /** defaults to GOOGLEAI_MODEL */
    model?: string;
}
