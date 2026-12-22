import config, { Caller } from '@pookiesoft/bongbot-core';
import type { AiModel } from './types.js';

const CALLER = new Caller();

export const chatgpt = createChatGpt();

export function createChatGpt({ apiKey, model }: ChatGptOptions = {}): AiModel {
    return {
        name: 'ChatGPT',
        async reply({ context, history, message }) {
            const { openai } = config.apis;
            const key = apiKey ?? openai.apikey;
            if (!key) throw new Error('OpenAI API key not set');
            const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
            const response = await CALLER.post(openai.url, '/v1/chat/completions', headers, {
                model: model ?? openai.model,
                messages: [{ role: 'system', content: context }, ...history, message],
            });
            const text: string | null = response.choices[0].message.content;
            if (!text) throw new Error('No response from AI');
            return text;
        },
    };
}

export interface ChatGptOptions {
    /** defaults to OPENAI_API_KEY */
    apiKey?: string;
    /** defaults to OPENAI_MODEL */
    model?: string;
}
