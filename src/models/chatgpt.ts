import { Caller } from '@pookiesoft/bongbot-core';
import { readConfig } from '../config.js';
import type { AiModel } from './types.js';

const CALLER = new Caller();
const CALLER_STATUS = /^Network response was not ok: (\d{3})/;

export const chatgpt = createChatGpt();

export function createChatGpt({ apiKey, model, url }: ChatGptOptions = {}): AiModel {
    return {
        name: 'ChatGPT',
        async reply({ context, history, message, signal }) {
            const { openai } = readConfig();
            const key = apiKey ?? openai.apiKey;
            if (!key) throw new Error('OpenAI API key not set');
            const baseUrl = (url ?? openai.url).replace(/\/$/, '');
            const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
            const usedModel = model ?? openai.model;
            const body = {
                model: usedModel,
                messages: [{ role: 'system', content: context }, ...history, message],
            };
            const response = await CALLER.post(baseUrl, '/v1/chat/completions', headers, body, signal).catch(
                rethrowWithStatus
            );
            const text: string | null = response.choices[0].message.content;
            if (!text) throw new Error('No response from AI');
            return { text, model: usedModel, tokens: response.usage?.total_tokens };
        },
    };
}

/** Caller only gives the HTTP status in its message */
function rethrowWithStatus(error: Error): never {
    const status = error.message.match(CALLER_STATUS)?.[1];
    throw status ? Object.assign(error, { status: Number(status) }) : error;
}

export interface ChatGptOptions {
    /** defaults to OPENAI_API_KEY */
    apiKey?: string;
    /** defaults to OPENAI_MODEL */
    model?: string;
    /** defaults to OPENAI_URL; the part before `/v1` */
    url?: string;
}
