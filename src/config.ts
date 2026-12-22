const PROVIDERS = ['OPENAI', 'GOOGLEAI'] as const;

export function readConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
    return {
        openai: {
            active: env.OPENAI_ACTIVE === 'true',
            apiKey: env.OPENAI_API_KEY,
            model: env.OPENAI_MODEL || 'gpt-6-luna',
        },
        googleai: {
            active: env.GOOGLEAI_ACTIVE === 'true',
            apiKey: env.GOOGLEAI_API_KEY,
            model: env.GOOGLEAI_MODEL || 'gemini-3.1-flash-lite',
            imageModel: env.GOOGLEAI_IMAGE_MODEL || 'gemini-3.1-flash-image',
        },
    };
}

export function validateConfig(env: NodeJS.ProcessEnv = process.env) {
    const problems = PROVIDERS.flatMap((provider) => findProblem(provider, env) ?? []);
    if (problems.length > 0) throw new Error(`Invalid AI settings:\n  - ${problems.join('\n  - ')}`);
}

function findProblem(provider: (typeof PROVIDERS)[number], env: NodeJS.ProcessEnv) {
    const active = env[`${provider}_ACTIVE`];
    if (!active || active === 'false') return;
    if (active !== 'true') return `${provider}_ACTIVE must be true or false, but is "${active}"`;
    if (!env[`${provider}_API_KEY`]) return `${provider}_API_KEY is required when ${provider}_ACTIVE=true`;
}

export interface AiConfig {
    openai: ProviderConfig;
    googleai: ProviderConfig & { imageModel: string };
}

interface ProviderConfig {
    active: boolean;
    apiKey?: string;
    model: string;
}
