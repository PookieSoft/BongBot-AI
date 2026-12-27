# Project: BongBot-AI

## Project Description

A Discord chatbot built in TypeScript, answering through OpenAI or Google Gemini. It runs standalone (Node, in Docker) and is also published as a package that composite bots register. Shared infrastructure (start-up, helpers, loggers, config, responses) lives in the `@pookiesoft/bongbot-core` package.

The code was migrated from BongBot's `src/commands/chat_ai.ts`. The command takes its model through dependency injection: it depends only on the `AiModel` interface.

## Tech Stack:

- Bot: TypeScript, Node 26 (distroless Docker image). The package also supports Bun 1.4.0 or later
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
3. **Refactor** - With all tests green, clean up the code and tests while keeping the full suite passing. Re-run tests after every refactor. Read the whole diff for the cycle, looking for duplication, dead branches, needless types and overlapping tests.

Rules:

- Never change behaviour in `src/` without a failing test that requires the change.
- Work in small increments: one behaviour per Red-Green-Refactor cycle.
- Bug fixes start with a test that reproduces the bug and fails before the fix is applied.
- Do not delete, skip (`.skip`, `xit`, `.todo`), or weaken existing tests to make a change pass. If a test is genuinely wrong, fix the test as its own explicit step and explain why.
- Run the relevant test file after each step, and run the full suite (`npm test`) before considering a task complete. Coverage must stay at 100%, or `npm test` fails. CI also runs `npm run typecheck` and `npm run format:check`.
- When reporting work, state the test(s) written, that they were observed failing, and that they now pass.
- Commit each cycle in three steps: the test as one commit, the code that passes it as the second, then a separate `refactor:` commit.
- Every cycle needs its `refactor:` commit. If there is nothing to refactor, add an empty one that says so: `git commit --allow-empty -m "refactor: nothing to refactor in <cycle>"`.
- A PR that changes behaviour without a `refactor:` commit for each cycle will be rejected.
- Negative paths must be explicitly tested. If a branch is unreachable, ask "why". If it is truly unreachable, remove it.

### Final pass: remove verbosity

After complete, validate all code with a sub agent for verbose logic, and refactor away any verbosity as a final pass to ensure minimal code is the final output.

The sub agent gives an unbiased review, because it starts with a fresh context and has this one task.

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

On `SIGINT` or `SIGTERM`, core runs the registered cleanup, disconnects and exits. The chat command registers its own cleanup with core's `onShutdown`, so a host bot does not have to close it.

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
