import { describe, it, expect } from 'vitest';
import { readConfig, validateConfig } from '../src/config.js';

describe('readConfig', () => {
    it('has both providers off, with default models, when nothing is set', () => {
        expect(readConfig({})).toEqual({
            openai: { active: false, model: 'gpt-6-luna', url: 'https://api.openai.com' },
            googleai: { active: false, model: 'gemini-3.1-flash-lite', imageModel: 'gemini-3.1-flash-image' },
            cooldownSeconds: 10,
            databasePath: './data/ai.db',
            imageProvider: 'booru',
            timeoutSeconds: 30,
        });
    });

    it('reads every setting from the environment', () => {
        const env = {
            OPENAI_ACTIVE: 'true',
            OPENAI_API_KEY: 'openai_key',
            OPENAI_MODEL: 'openai-model',
            OPENAI_URL: 'http://localhost:11434',
            GOOGLEAI_ACTIVE: 'true',
            GOOGLEAI_API_KEY: 'google_key',
            GOOGLEAI_MODEL: 'google-model',
            GOOGLEAI_IMAGE_MODEL: 'image-model',
            AI_IMAGE_PROVIDER: 'gemini',
            AI_IMAGE_SEARCH: 'tsundere',
            AI_COOLDOWN_SECONDS: '0',
            AI_DATABASE_PATH: '/data/own.db',
            AI_TIMEOUT_SECONDS: '90',
        };
        expect(readConfig(env)).toEqual({
            openai: { active: true, apiKey: 'openai_key', model: 'openai-model', url: 'http://localhost:11434' },
            googleai: { active: true, apiKey: 'google_key', model: 'google-model', imageModel: 'image-model' },
            cooldownSeconds: 0,
            databasePath: '/data/own.db',
            imageProvider: 'gemini',
            imageSearch: 'tsundere',
            timeoutSeconds: 90,
        });
    });

    it('uses the defaults when settings are left blank', () => {
        const { openai, googleai } = readConfig({
            OPENAI_URL: '',
            OPENAI_MODEL: '',
            GOOGLEAI_MODEL: '',
            GOOGLEAI_IMAGE_MODEL: '',
        });
        expect(openai).toMatchObject({ model: 'gpt-6-luna', url: 'https://api.openai.com' });
        expect(googleai).toMatchObject({ model: 'gemini-3.1-flash-lite', imageModel: 'gemini-3.1-flash-image' });
    });
});

describe('validateConfig', () => {
    it.each([
        ['nothing is set', {}],
        ['the providers are left blank', { OPENAI_ACTIVE: '', GOOGLEAI_ACTIVE: '' }],
        ['inactive providers have no key', { OPENAI_ACTIVE: 'false', GOOGLEAI_ACTIVE: 'false' }],
        ['OpenAI is inactive, whatever its URL', { OPENAI_URL: 'nonsense' }],
        [
            'OpenAI has its own URL',
            { OPENAI_ACTIVE: 'true', OPENAI_API_KEY: 'key', OPENAI_URL: 'http://localhost:11434' },
        ],
        ['an active provider has a key', { GOOGLEAI_ACTIVE: 'true', GOOGLEAI_API_KEY: 'key' }],
    ])('accepts the settings when %s', (_reason, env) => {
        expect(() => validateConfig(env)).not.toThrow();
    });

    it.each([
        ['OPENAI_ACTIVE', 'OPENAI_API_KEY'],
        ['GOOGLEAI_ACTIVE', 'GOOGLEAI_API_KEY'],
    ])('rejects %s=true without %s', (active, key) => {
        expect(() => validateConfig({ [active]: 'true', [key]: '' })).toThrow(`${key} is required when ${active}=true`);
    });

    it('rejects an active setting that is neither true nor false', () => {
        expect(() => validateConfig({ GOOGLEAI_ACTIVE: 'yes' })).toThrow(
            'GOOGLEAI_ACTIVE must be true or false, but is "yes"'
        );
    });

    it.each(['nonsense', 'localhost:11434', 'https://'])('rejects "%s" as the OpenAI URL', (url) => {
        expect(() => validateConfig({ OPENAI_ACTIVE: 'true', OPENAI_API_KEY: 'key', OPENAI_URL: url })).toThrow(
            `OPENAI_URL must be a full http or https URL, but is "${url}"`
        );
    });

    it('reports every problem at once', () => {
        expect(() => validateConfig({ OPENAI_ACTIVE: 'True', GOOGLEAI_ACTIVE: 'true' })).toThrow(
            /^Invalid AI settings:\n {2}- OPENAI_ACTIVE must be .*\n {2}- GOOGLEAI_API_KEY is required/
        );
    });

    it('requires a Google AI key for generated pictures, whichever model replies', () => {
        const env = { OPENAI_ACTIVE: 'true', OPENAI_API_KEY: 'key', AI_IMAGE_PROVIDER: 'gemini' };
        expect(() => validateConfig(env)).toThrow('GOOGLEAI_API_KEY is required when AI_IMAGE_PROVIDER=gemini');
        expect(() => validateConfig({ ...env, GOOGLEAI_API_KEY: 'key' })).not.toThrow();
    });
});
