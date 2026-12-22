# BongBot-AI

![Build Status](https://img.shields.io/github/actions/workflow/status/PookieSoft/BongBot-AI/deploy.yml?label=Production%20Deploy&logo=github)
![Coverage](https://codecov.io/gh/PookieSoft/BongBot-AI/branch/main/graph/badge.svg)
![License](https://img.shields.io/github/license/PookieSoft/BongBot-AI?v=2)
![Node Version](https://img.shields.io/badge/node-%3E%3D24.0.0-brightgreen?logo=node.js)

A Discord chatbot with a tsundere personality. It is a microservice in the BongBot ecosystem. Replies come from OpenAI, Google Gemini, or [a model you write yourself](#use-your-own-model).

- Chat with `/chat`, or mention the bot with a message.
- Replies can show a matching picture from [Safebooru](https://safebooru.org).

## Run with Docker

You need [Docker](https://www.docker.com/get-started), a Discord bot token from the [Discord Developer Portal](https://discord.com/developers/applications), and an OpenAI or Google AI API key. Enable the Message Content intent for your bot in the portal.

1. Clone the repository:

    ```bash
    git clone https://github.com/PookieSoft/BongBot-AI.git
    cd BongBot-AI
    ```

2. Create a `.env` file (see [Environment Variables](#environment-variables)):

    ```bash
    cp .env.example .env
    ```

3. Build and run the container. The build needs `NODE_AUTH_TOKEN` (see [Local Development](#local-development)):

    ```bash
    docker build --secret id=NODE_AUTH_TOKEN,env=NODE_AUTH_TOKEN -t bongbot-ai .
    docker run --env-file .env --volume ./logs:/app/logs bongbot-ai
    ```

    The volume keeps the logs when the container is removed. Without it, the bot warns once and logs to the console, which `docker logs` shows.

Use Docker for local development too.

## Environment Variables

| Variable              | Required              | Description                                                                  |
| --------------------- | --------------------- | ---------------------------------------------------------------------------- |
| `DISCORD_API_KEY`     | ✅                    | Your Discord bot token                                                       |
| `DISCORD_CHANNEL_ID`  | ❌                    | Default channel ID for info card on bot launch                               |
| `OPENAI_ACTIVE`       | ❌                    | `true` or `false`: use OpenAI (default `false`)                              |
| `OPENAI_API_KEY`      | When OpenAI is active | OpenAI API key                                                               |
| `OPENAI_MODEL`        | ❌                    | OpenAI model (default `gpt-6-luna`)                                          |
| `OPENAI_URL`          | ❌                    | API address, without `/v1` (default `https://api.openai.com`)                |
| `GOOGLEAI_ACTIVE`     | ❌                    | `true` or `false`: use Gemini (default `false`)                              |
| `GOOGLEAI_API_KEY`    | When Gemini is active | Google AI API key                                                            |
| `GOOGLEAI_MODEL`      | ❌                    | Gemini text model (default `gemini-3.1-flash-lite`)                          |
| `AI_COOLDOWN_SECONDS` | ❌                    | Seconds each user waits between messages (default `10`, `0` turns it off)    |
| `AI_TIMEOUT_SECONDS`  | ❌                    | Seconds to wait for the model before giving up (default `30`, at most `900`) |
| `AI_IMAGE_SEARCH`     | ❌                    | What to search for [pictures](#pictures) of, e.g. `tsundere` (no default)    |

- `OPENAI_ACTIVE` and `GOOGLEAI_ACTIVE` choose the standalone bot's model. In your own bot, you choose it in code.
- OpenAI takes precedence if both providers are active.
- With neither active, the bot replies that no AI service is active.
- The standalone bot stops at startup if an active provider has no API key, or if an `ACTIVE` setting is not `true` or `false`.

### Use an OpenAI-Compatible Service

Set `OPENAI_URL` to use another service that copies OpenAI's chat completions API, such as Ollama:

```ini
OPENAI_ACTIVE=true
OPENAI_URL=http://localhost:11434
OPENAI_API_KEY=ollama
OPENAI_MODEL=llama3.2
```

- Leave out the `/v1`: the bot adds `/v1/chat/completions` itself.
- `OPENAI_API_KEY` must not be empty. If the service needs no key, use any value.
- In Docker, `localhost` is the container itself. Use an address the container can reach.

### Check Which Models Your Key Can Use

`gemini-3.1-flash-lite` works with a free Google AI key. OpenAI models are paid.

If replies fail because a model is not found, list the models your key can see, and set `GOOGLEAI_MODEL` or `OPENAI_MODEL` to one of them:

```bash
# Gemini
curl -H "x-goog-api-key: $GOOGLEAI_API_KEY" "https://generativelanguage.googleapis.com/v1/models?pageSize=1000"

# OpenAI
curl -H "Authorization: Bearer $OPENAI_API_KEY" https://api.openai.com/v1/models
```

A listed Gemini model may still have no free quota. See [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) for the models with a free tier.

## Commands

- `/chat input:<message>` - Talk to the bot.
- Mention the bot with a message to do the same without a slash command.
- Other people, roles and channels you mention reach the bot by name, e.g. `@Bob`.

Chat works only in servers, not in DMs.

Each user can send one message every 10 seconds, across all channels and servers. Sooner than that, the bot asks them to wait and does not call the model, which protects your quota. Change this with `AI_COOLDOWN_SECONDS`.

## Pictures

Set `AI_IMAGE_SEARCH` to one or more [Safebooru tags](https://safebooru.org/index.php?page=tags&s=list), separated by spaces. Each reply then shows a random picture that matches all of them, with a link to its source:

```ini
AI_IMAGE_SEARCH=smug cat_ears
```

- **Choose tags that suit the bot's personality.** The default one is a tsundere, so `.env.example` uses `tsundere`.
- Safebooru needs no account or API key.
- Without `AI_IMAGE_SEARCH`, the bot warns at startup and replies show a bundled picture. They also do if the search fails, finds nothing, or takes longer than `AI_TIMEOUT_SECONDS`. The reason is logged.
- The bot stops at startup if the tags are not valid. Use only letters, digits and `_ ( ) . * -`. Start a tag with `-` to exclude it.
- `ALLOW_AI_IMAGES=true` includes AI-generated pictures, which are left out by default.
- `IMAGE_PROVIDER=gelbooru` searches Gelbooru, which may require `GELBOORU_API_KEY` and `GELBOORU_USER_ID`. Chat always asks it for safe pictures, even if `GELBOORU_SFW=false`.

## Chat History

- Each channel or thread has its own conversation, shared by everyone in it. The bot sees who said what by their nickname, or their display name or username if they have none.
- It keeps the last 100 messages, counting its own replies, up to 20,000 characters in total. The oldest are dropped first.
- A conversation is forgotten after an hour without a reply from the bot.
- **History is held in memory and is lost when the bot restarts.**

## Use in Your Own Bot

Any discord.js bot can run `/chat` alongside its own commands. It needs Node 24 or later. You only import `@pookiesoft/bongbot-ai`: the BongBot code it uses is bundled into the package.

### 1. Install the Package

The package is on GitHub Packages. Add this `.npmrc` to your bot, and set `NODE_AUTH_TOKEN` to a token with `read:packages` (see [Local Development](#local-development)):

```ini
@pookiesoft:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```bash
npm install @pookiesoft/bongbot-ai discord.js@14
```

`discord.js` 14 is a peer dependency, so your bot must install it itself.

### 2. Copy the Response Images

Replies without a [picture from Safebooru](#pictures), and error messages, attach a random one from `./dist/responses`, relative to your bot's working directory. **Copy the bundled pictures there, or those replies fail:**

```bash
mkdir -p dist/responses
cp -r node_modules/@pookiesoft/bongbot-ai/dist/responses/. dist/responses/
```

Bots built on `@pookiesoft/bongbot-core` usually have this folder already.

### 3. Choose a Model and Register the Command

`chatbot.getData(model)` builds the command. Pass it one of these models:

| Model     | Reads                                          |
| --------- | ---------------------------------------------- |
| `gemini`  | `GOOGLEAI_API_KEY`, `GOOGLEAI_MODEL`           |
| `chatgpt` | `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_URL` |

Set those [environment variables](#environment-variables) before anyone uses `/chat`: they are read for each reply. To pass the settings in code instead, use `createGemini({ apiKey, model })` or `createChatGpt({ apiKey, model, url })`.

Build the command once, as each one keeps its own chat history and cooldowns. To set the cooldown or timeout in code, use `chatbot.getData(gemini, { cooldownSeconds: 30, timeoutSeconds: 60 })`.

To show [pictures](#pictures), set `AI_IMAGE_SEARCH` before you build the command, or use `chatbot.getData(gemini, { imageSearch: 'tsundere' })`. To find them somewhere else, pass your own `imageProvider`, an object that implements `ImageProvider`.

Then send the command to Discord with the rest of your commands:

```ts
// chat.ts
import { chatbot, gemini } from '@pookiesoft/bongbot-ai';

export const chat = chatbot.getData(gemini);
```

```ts
import { REST, Routes } from 'discord.js';
import { chat } from './chat.js';

const rest = new REST().setToken(process.env.DISCORD_TOKEN!);
await rest.put(Routes.applicationCommands(process.env.DISCORD_CLIENT_ID!), {
    body: [chat.toJSON() /* ...your other commands */],
});
```

### 4. Handle the Slash Command

`execute(interaction, client)` does not reply. It returns a reply payload, which your bot sends. Defer first, because a model can take longer than Discord's 3-second limit:

```ts
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { chat } from './chat.js';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'chat') return;
    await interaction.deferReply();
    try {
        await interaction.editReply(await chat.execute(interaction, client));
    } catch (error) {
        console.error(error);
        await interaction.editReply('Something went wrong.');
    }
});

await client.login(process.env.DISCORD_TOKEN);
```

- **When the model fails or takes longer than `AI_TIMEOUT_SECONDS`, `execute` returns a friendly reply** and logs the full error. Users never see the provider's own message.
- **A request that takes too long is cancelled,** but it can still count towards your quota. Google says it charges for cancelled requests.
- **Logs go to the `logs` folder** in your bot's working directory. If there is no such folder, they go to the console.
- **The logger needs a session ID.** Set one when your bot starts: `process.env.SESSION_ID = crypto.randomUUID()`. Bots started with `@pookiesoft/bongbot-core` already have one.
- `execute` still throws for other problems, such as `/chat` used in a server the bot has not joined, so catch errors as above. Bots started with `@pookiesoft/bongbot-core` already do this.

### 5. Chat by Mention (Optional)

To let users chat by mentioning the bot, call `executeLegacy(message, client)` from a message handler. It returns a payload and handles failures like `execute`.

It needs the `GuildMessages` and `MessageContent` intents, and Message Content enabled for your bot in the Discord Developer Portal. See [`src/standalone.ts`](src/standalone.ts) for a complete handler.

### Use Your Own Model

Write an object that implements `AiModel`, and pass it to `getData` like the built-in models:

```ts
import { chatbot } from '@pookiesoft/bongbot-ai';
import type { AiModel } from '@pookiesoft/bongbot-ai';

const ollama: AiModel = {
    name: 'Llama', // shown in the help command
    async reply({ context, history, message, signal }) {
        const response = await fetch('http://localhost:11434/api/chat', {
            method: 'POST',
            signal,
            body: JSON.stringify({
                model: 'llama3.2',
                stream: false,
                messages: [{ role: 'system', content: context }, ...history, message],
            }),
        });
        if (!response.ok) {
            throw Object.assign(new Error(`Ollama failed: ${response.status}`), { status: response.status });
        }
        return (await response.json()).message.content;
    },
};

export const chat = chatbot.getData(ollama);
```

- `context` is the bot's personality. Send it as the system prompt.
- `history` holds the earlier messages, oldest first. `message` is the new one, and is not in `history`.
- Each message has a `role` (`user` or `assistant`) and its `content`. User messages start with the author's name, e.g. `Nick: hello`.
- `signal` is aborted when the bot stops waiting, after 30 seconds by default. Pass it on to cancel the request.
- Return the reply as text, or throw if there is none. A failed reply is not added to the history.
- Give the error the HTTP `status` if you have it. The bot then tells users whether it is out of quota (402 or 429) or busy (503).

## Local Development

Dependencies include `@pookiesoft/bongbot-core`, a private GitHub Packages package. You need a GitHub token to install it.

1. Create a GitHub classic personal access token:
    - Go to **GitHub Settings > Developer settings > Personal access tokens > Tokens (classic)**
    - Give it the `read:packages` scope
    - Authorise it for the **PookieSoft** organisation

2. Set the token in your environment:

    ```bash
    echo 'export NODE_AUTH_TOKEN=ghp_yourTokenHere' >> ~/.bashrc
    source ~/.bashrc
    ```

3. Install dependencies:

    ```bash
    npm install
    ```

4. Build and run with Docker, as in [Run with Docker](#run-with-docker) step 3.

## Testing

Tests use Vitest. HTTP calls are mocked with MSW, so no API keys are needed:

```bash
# Run all tests
npm test

# Watch mode
npx vitest

# Run specific test file
npm test -- tests/commands/chat_ai.test.ts
```

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes and add tests
4. Run tests: `npm test`
5. Commit your changes: `git commit -am 'Add feature'`
6. Push to the branch: `git push origin feature-name`
7. Submit a pull request

See [CONTRIBUTING.md](CONTRIBUTING.md) for the rules on AI-assisted contributions.

## Licence

MIT. See [LICENSE](LICENSE).
