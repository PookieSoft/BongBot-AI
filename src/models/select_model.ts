import { readConfig, validateConfig } from '../config.js';
import { chatgpt } from './chatgpt.js';
import { gemini } from './gemini.js';
import type { AiModel } from './types.js';

const NO_MODEL: AiModel = {
    name: 'no AI service',
    reply: async () => 'Hmph! Why are you trying to talk to me when no AI service is active?',
};

/** the model for the standalone bot, from OPENAI_ACTIVE and GOOGLEAI_ACTIVE */
export function selectModel(): AiModel {
    validateConfig();
    const { openai, googleai } = readConfig();
    if (openai.active) return chatgpt;
    if (googleai.active) return gemini;
    return NO_MODEL;
}
