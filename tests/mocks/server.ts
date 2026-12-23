import { http, HttpResponse } from 'msw';
import { defineNetwork, InterceptorSource } from 'msw/experimental';
import { setupServer } from 'msw/node';
import { FetchInterceptor } from '@mswjs/interceptors/fetch/web';
import type { ChatRequest } from '../../src/models/types.js';

export const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
export const GEMINI_TEXT_URL =
    'https://generativelanguage.googleapis.com/v1/models/gemini-3.1-flash-lite:generateContent';

export const GEMINI_IMAGE_URL =
    'https://generativelanguage.googleapis.com/v1/models/gemini-3.1-flash-image:generateContent';

export const REQUEST: ChatRequest = {
    context: 'be nice',
    history: [
        { role: 'user', content: 'Nick: first' },
        { role: 'assistant', content: 'reply' },
    ],
    message: { role: 'user', content: 'Nick: second' },
};

const HANDLERS = [
    http.post(OPENAI_URL, () => HttpResponse.json({ choices: [{ message: { content: 'openai response' } }] })),
    http.post(GEMINI_TEXT_URL, () => HttpResponse.json(geminiReply([{ text: 'gemini response' }]))),
];

export const server = process.versions.bun ? setupBunServer() : setupServer(...HANDLERS);

/** setupServer cannot see Bun's requests, so they would reach the real services */
function setupBunServer() {
    const network = defineNetwork({
        sources: [new InterceptorSource({ interceptors: [new FetchInterceptor() as any] })],
        handlers: HANDLERS,
    });
    return {
        listen({ onUnhandledFrame }: { onUnhandledFrame: 'error' }) {
            network.configure({ onUnhandledFrame });
            network.enable();
        },
        use: network.use.bind(network),
        resetHandlers: network.resetHandlers.bind(network),
        close: () => network.disable(),
    };
}

export function geminiReply(parts: object[]) {
    return { candidates: [{ content: { role: 'model', parts } }] };
}
