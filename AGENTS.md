# Project: BongBot-AI

## Project Description

A Discord chatbot built in TypeScript, answering through OpenAI or Google Gemini. It runs standalone (Node, in Docker) and is also published as a package that composite bots register. Shared infrastructure (start-up, helpers, loggers, config, responses) lives in the `@pookiesoft/bongbot-core` package.

The code was migrated from BongBot's `src/commands/chat_ai.ts`. The command takes its model through dependency injection: it depends only on the `AiModel` interface.

## v1.0 Target

We are working on the `v1.0` branch to reach v1.0, which will be merged into `main`. Until the issues below are closed, `v1.0` is the target branch for every pull request: branch from `v1.0` and open pull requests against it, not `main`.

- [#2](https://github.com/PookieSoft/BongBot-AI/issues/2) - AI model contract: inject the model, export `gemini` and `chatgpt`
- [#3](https://github.com/PookieSoft/BongBot-AI/issues/3) - Fix image generation: search BongBot-Booru with a configurable search term
- [#4](https://github.com/PookieSoft/BongBot-AI/issues/4) - Let developers set the bot's persona
- [#5](https://github.com/PookieSoft/BongBot-AI/issues/5) - Chat history: per channel, bounded, and injectable
- [#6](https://github.com/PookieSoft/BongBot-AI/issues/6) - Add timeouts and friendly errors for AI provider failures
- [#7](https://github.com/PookieSoft/BongBot-AI/issues/7) - Gemini receives every message twice, and failed replies corrupt chat history
- [#8](https://github.com/PookieSoft/BongBot-AI/issues/8) - Move AI config out of bongbot-core and update stale model defaults
- [#9](https://github.com/PookieSoft/BongBot-AI/issues/9) - Migrate from deprecated `@google/generative-ai` to `@google/genai`
- [#10](https://github.com/PookieSoft/BongBot-AI/issues/10) - Mentions of other users are stripped from chat messages
- [#11](https://github.com/PookieSoft/BongBot-AI/issues/11) - Add a per-user chat cooldown to protect the free-tier quota
- [#12](https://github.com/PookieSoft/BongBot-AI/issues/12) - Store chat history in SQLite so it survives restarts
- [#23](https://github.com/PookieSoft/BongBot-AI/issues/23) - A failed Discord reply crashes the standalone bot
- [#24](https://github.com/PookieSoft/BongBot-AI/issues/24) - Use `member.displayName` for the author's name
- [#25](https://github.com/PookieSoft/BongBot-AI/issues/25) - Replies over 4,096 characters fail, but are saved to history
- [#26](https://github.com/PookieSoft/BongBot-AI/issues/26) - Model failures throw in host bots without a `logs/` folder
- [#27](https://github.com/PookieSoft/BongBot-AI/issues/27) - Check types, formatting and coverage in CI
- [#28](https://github.com/PookieSoft/BongBot-AI/issues/28) - Cancel model requests that time out
- [#29](https://github.com/PookieSoft/BongBot-AI/issues/29) - `/chat` is offered in DMs, where it always fails
- [#30](https://github.com/PookieSoft/BongBot-AI/issues/30) - Published types import bongbot-core, which consumers do not have
- [#31](https://github.com/PookieSoft/BongBot-AI/issues/31) - Run the container as a non-root user and shut down on `SIGTERM`
- [#32](https://github.com/PookieSoft/BongBot-AI/issues/32) - Tidy the package and build settings
- [#33](https://github.com/PookieSoft/BongBot-AI/issues/33) - Document the core settings and what is sent to AI providers
- [#34](https://github.com/PookieSoft/BongBot-AI/issues/34) - Log model use, and link errors to their interaction
- [#35](https://github.com/PookieSoft/BongBot-AI/issues/35) - Turn on secret scanning and push protection

## Tech Stack:

- Bot: TypeScript, Node 24 (distroless Docker image). The package also supports Bun 1.4.0 or later
- Bundler: esbuild
- Models: OpenAI chat completions (over `Caller`), Google Gemini (`@google/genai`)
- Testing: Vitest (`@vitest/coverage-v8`), MSW
- Core Library: @pookiesoft/bongbot-core
- Pictures: @pookiesoft/bongbot-booru

## Code Conventions

Follow the TypeScript conventions in [`.claude/skills/typescript/SKILL.md`](.claude/skills/typescript/SKILL.md): naming and casing (including `snake_case` file names), formatting, file layout order, early returns, `interface` vs `type`, imports, type co-location, constant naming and dependency injection. Read it before writing or reviewing code.

The rules in this file are specific to this project and take precedence over the skill where they are more detailed.

## Project Structure

- `src/` - Main source code
    - `standalone.ts` - Entry point for the standalone bot
    - `index.ts` - Package exports for composite bots
    - `config.ts` - AI settings from the environment: `readConfig`, and `validateConfig` for the standalone bot's startup
    - `commands/` - Slash commands
        - `build_commands.ts` - Builds the command list passed to bongbot-core
        - `chat_ai.ts` - The `/chat` command: `getData(model, options)` returns a `ChatCommand` with its own model and history
    - `helpers/cooldown.ts` - The per-user chat cooldown
    - `helpers/open_database.ts` - Opens the SQLite database and migrates its tables
    - `images/` - `ImageProvider` contract (`types.ts`) the default one, which searches a booru (`booru.ts`), and the optional Gemini generator (`gemini_images.ts`)
    - `history/` - `ChatHistoryStore` contract (`types.ts`), the default SQLite store and the in-memory one
    - `models/` - `AiModel` contract (`types.ts`) and the `chatgpt` and `gemini` models
        - `model_failure.ts` - The model timeout, and what users are told when a model fails
        - `select_model.ts` - Picks the standalone bot's model from the environment
- `tests/` - Test files, mirroring the `src/` layout
    - `setup.ts` - MSW lifecycle and a silent logger, so tests never write to `logs/`
    - `mocks/server.ts` - MSW server and default OpenAI and Gemini handlers, with its own set-up for Bun
- `daemons/` - systemd units for production and per-branch dev deployments
- `logs/` - Runtime logs (in `.gitignore`, never commit)
- `data/` - The SQLite database, with users' messages (in `.gitignore`, never commit)

## Shared Code (bongbot-core)

The following are imported from `@pookiesoft/bongbot-core` and should NOT be duplicated locally:

- `basicStart` - Bot start-up and lifecycle, including validation of required config
- `commandBuilder` - Registers commands into `bot.commands`
- `Caller` - HTTP client wrapper with SSRF protection
- `buildError`, `buildUnknownError` - Standardized error response formatting
- `EMBED_BUILDER` - Discord embed construction utilities
- `LOGGER` - Logging service
- `ExtendedClient`, `Logger` - TypeScript interfaces

## Important Notes

- API calls should use `Caller` from `@pookiesoft/bongbot-core`
- New components should have an accompanying test file and aim for 100% coverage
- Dependency Injection should be used to reduce individual complexity

## Test-Driven Development (Mandatory)

Every change in behaviour MUST strictly follow TDD using the Red-Green-Refactor cycle, however small or trivial it seems.

Tests assert behaviour, not implementation. A change that does not alter behaviour (e.g. re-architecting a service) needs no new failing test. The existing tests must cover the code and pass before and after, without changing what they assert. If coverage is missing, first add tests for the current behaviour.

1. **Red** - Write a failing test first that describes the desired behaviour. Run it and confirm it fails for the expected reason (not a syntax/import error) before writing any production code.
2. **Green** - Write the minimum production code needed to make the failing test pass. Do not add untested behaviour, speculative features, or extra branches.
3. **Refactor** - With all tests green, clean up the code and tests while keeping the full suite passing. Re-run tests after every refactor.

Rules:

- Never change behaviour in `src/` without a failing test that requires the change.
- Work in small increments: one behaviour per Red-Green-Refactor cycle.
- Bug fixes start with a test that reproduces the bug and fails before the fix is applied.
- Do not delete, skip (`.skip`, `xit`, `.todo`), or weaken existing tests to make a change pass. If a test is genuinely wrong, fix the test as its own explicit step and explain why.
- Run the relevant test file after each step, and run the full suite (`npm test`) before considering a task complete. Coverage must stay at 100%, or `npm test` fails. CI also runs `npm run typecheck` and `npm run format:check`.
- When reporting work, state the test(s) written, that they were observed failing, and that they now pass.
- Once a Red - Green - Refactor cycle is complete, commit that increment.
- Negative paths must be explicitly tested. If a branch is unreachable, ask "why". If it is truly unreachable, remove it.

## Build and Development Commands

```bash
# Build the standalone bot for production (minified)
npm run build

# Build the package for composite bots (ESM bundle + type declarations)
npm run build:lib

# Build and run in Docker for dev (requires docker and NODE_AUTH_TOKEN)
npm run build-dev

# Run all tests with coverage
npm test

# Run all tests under Bun
npm run test:bun

# Run a single test file (coverage off, as one file cannot reach 100%)
npx vitest run --coverage.enabled=false tests/commands/chat_ai.test.ts

# Run tests matching a pattern
npx vitest run --coverage.enabled=false -t "should return"

# Watch mode
npx vitest

# Format all files with Prettier / check formatting without writing
npm run format
npm run format:check

# Check types in src/ and tests/
npm run typecheck
```

### Entry Point and Bot Lifecycle

`src/standalone.ts` bootstraps the standalone bot:

1. Calls bongbot-core's `basicStart` with `buildCommands`, which checks the AI settings; core checks the Discord token and handles slash commands
2. On `messageCreate`, sends mentions with text to the chatbot (`executeLegacy`); a mention without text gets a hint

`src/index.ts` is the package entry for composite bots. It exports `chatbot`, whose `getData(model)` builds the command, the `gemini` and `chatgpt` models, and the types for writing a custom model.

### Command Structure

Commands follow a consistent pattern with required exports:

- `data`: SlashCommandBuilder definition
- `execute(interaction, bot)`: Main handler for slash commands
- `fullDesc`: Object with `description` and `options` for the help command

`/chat` also has `executeLegacy(message, bot)`, for mention-based invocation with content.

Commands are registered in `src/commands/build_commands.ts`. Add new commands to the array passed to `commandBuilder` there.

### Testing Setup

Tests use **Vitest** (not Jest) with MSW for HTTP mocking. Configuration lives in `vitest.config.ts`. Unhandled HTTP requests fail the test, so no test can reach a real provider.

- Test the command with a fake `AiModel`, and each real model with MSW. Build a new command per test: `tests/setup.ts` keeps each one's chat history in memory.
- `tests/esbuild_config.test.ts` builds the library bundle into `dist/` and imports it under Node.
- `tests/published_types.test.ts` compiles a small bot against the published types, without bongbot-core. Published types must not import it, because consumers do not have it.

Vitest conventions:

- Import test APIs explicitly from `vitest` (`import { vi, describe, it, expect } from 'vitest'`); globals are not enabled. Do not use `jest.*` or `@jest/globals`.
- Mock modules with `vi.doMock(path, factory)` followed by `await import(...)` of the module under test, or with hoisted `vi.mock` plus `vi.hoisted` for shared mock state.
- Mocks used with `new` need `function` implementations (`mockImplementation(function () { ... })`); arrow functions cannot be constructed.
- `clearMocks` is disabled (matching Jest's default): call history persists across tests until a test clears it, so call `vi.clearAllMocks()` in `beforeEach` where needed.
- Override a default HTTP handler in one test with `server.use(...)`; `tests/setup.ts` resets it afterwards.
- Use `vi.useFakeTimers()` for time-dependent tests.
- `npm test` writes `coverage/coverage-summary.json`, `coverage/lcov.info` and `test-results/junit.xml`, which the shared CI reads. Keep those reporters when changing the config.
