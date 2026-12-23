const PROVIDERS = ['OPENAI', 'GOOGLEAI'] as const;

export function readConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
    return {
        openai: {
            active: env.OPENAI_ACTIVE === 'true',
            apiKey: env.OPENAI_API_KEY,
            model: env.OPENAI_MODEL || 'gpt-6-luna',
            url: env.OPENAI_URL || 'https://api.openai.com',
        },
        googleai: {
            active: env.GOOGLEAI_ACTIVE === 'true',
            apiKey: env.GOOGLEAI_API_KEY,
            model: env.GOOGLEAI_MODEL || 'gemini-3.1-flash-lite',
            imageModel: env.GOOGLEAI_IMAGE_MODEL || 'gemini-3.1-flash-image',
        },
        cooldownSeconds: Number(env.AI_COOLDOWN_SECONDS || 10),
        databasePath: env.AI_DATABASE_PATH || './data/ai.db',
        imageProvider: env.AI_IMAGE_PROVIDER || 'booru',
        imageSearch: env.AI_IMAGE_SEARCH || undefined,
        timeoutSeconds: Number(env.AI_TIMEOUT_SECONDS || 30),
    };
}

export function validateConfig(env: NodeJS.ProcessEnv = process.env) {
    const problems = PROVIDERS.flatMap((provider) => findProblem(provider, env) ?? []);
    const { openai, googleai, imageProvider } = readConfig(env);
    const { active, url } = openai;
    if (active && !isHttpUrl(url)) problems.push(`OPENAI_URL must be a full http or https URL, but is "${url}"`);
    if (imageProvider === 'gemini' && !googleai.apiKey) {
        problems.push('GOOGLEAI_API_KEY is required when AI_IMAGE_PROVIDER=gemini');
    }
    if (problems.length > 0) throw new Error(`Invalid AI settings:\n  - ${problems.join('\n  - ')}`);
}

function findProblem(provider: (typeof PROVIDERS)[number], env: NodeJS.ProcessEnv) {
    const active = env[`${provider}_ACTIVE`];
    if (!active || active === 'false') return;
    if (active !== 'true') return `${provider}_ACTIVE must be true or false, but is "${active}"`;
    if (!env[`${provider}_API_KEY`]) return `${provider}_API_KEY is required when ${provider}_ACTIVE=true`;
}

function isHttpUrl(url: string) {
    return /^https?:\/\//.test(url) && URL.canParse(url);
}

export interface AiConfig {
    openai: ProviderConfig & { url: string };
    googleai: ProviderConfig & { imageModel: string };
    cooldownSeconds: number;
    databasePath: string;
    imageProvider: string;
    imageSearch?: string;
    timeoutSeconds: number;
}

interface ProviderConfig {
    active: boolean;
    apiKey?: string;
    model: string;
}
