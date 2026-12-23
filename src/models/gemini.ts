import { GoogleGenAI } from '@google/genai';
import { readConfig } from '../config.js';
import type { AiModel, ChatMessage } from './types.js';

const MAX_OUTPUT_TOKENS = 2000;

export const gemini = createGemini();

export function createGemini({ apiKey, model }: GeminiOptions = {}): AiModel {
    return {
        name: 'Google Gemini',
        async reply({ context, history, message, signal }) {
            const { googleai } = readConfig();
            const key = apiKey ?? googleai.apiKey;
            if (!key) throw new Error('Google API key not set');
            const usedModel = model ?? googleai.model;
            const { text, usageMetadata } = await new GoogleGenAI({ apiKey: key }).models.generateContent({
                model: usedModel,
                contents: [...history, message].map(toContent),
                config: { systemInstruction: context, maxOutputTokens: MAX_OUTPUT_TOKENS, abortSignal: signal },
            });
            if (!text) throw new Error('No response from AI - potentially malicious prompt?');
            return { text, model: usedModel, tokens: usageMetadata?.totalTokenCount };
        },
    };
}

function toContent({ role, content }: ChatMessage) {
    return { role: role === 'assistant' ? 'model' : 'user', parts: [{ text: content }] };
}

export interface GeminiOptions {
    /** defaults to GOOGLEAI_API_KEY */
    apiKey?: string;
    /** defaults to GOOGLEAI_MODEL */
    model?: string;
}
