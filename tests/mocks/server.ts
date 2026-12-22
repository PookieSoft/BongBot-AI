import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ChatRequest } from '../../src/models/types.js';

export const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
export const GEMINI_TEXT_URL =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent';
export const GEMINI_IMAGE_URL =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent';

export const REQUEST: ChatRequest = {
    context: 'be nice',
    history: [
        { role: 'user', content: 'Nick: first' },
        { role: 'assistant', content: 'reply' },
    ],
    message: { role: 'user', content: 'Nick: second' },
};

export const server = setupServer(
    http.post(OPENAI_URL, () => HttpResponse.json({ choices: [{ message: { content: 'openai response' } }] })),
    http.post(GEMINI_TEXT_URL, () => HttpResponse.json(geminiReply([{ text: 'gemini response' }]))),
    http.post(GEMINI_IMAGE_URL, () =>
        HttpResponse.json(
            geminiReply([{ inlineData: { mimeType: 'image/png', data: Buffer.from('image').toString('base64') } }])
        )
    )
);

export function geminiReply(parts: object[]) {
    return { candidates: [{ content: { role: 'model', parts } }] };
}
