import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const TSC_PATH = path.join(REPO_ROOT, 'node_modules/typescript/bin/tsc');
const TIMEOUT_MS = 60_000;
/** outside the repo, so that only the packages linked below can be found */
const CONSUMER_DIR = mkdtempSync(path.join(tmpdir(), 'ai-types-'));
const PACKAGE_DIR = path.join(CONSUMER_DIR, 'node_modules/@pookiesoft/bongbot-ai');
/** leaves out errors inside discord.js's own dependencies */
const OWN_ERROR = /^(bot\.ts|node_modules\/@pookiesoft\/)/;

describe('published types, in a bot without bongbot-core', () => {
    beforeAll(() => {
        mkdirSync(PACKAGE_DIR, { recursive: true });
        writeFileSync(path.join(CONSUMER_DIR, 'package.json'), '{ "type": "module" }');
        writeFileSync(path.join(PACKAGE_DIR, 'package.json'), '{ "type": "module", "types": "./index.d.ts" }');
        for (const name of ['discord.js', '@types']) {
            symlinkSync(path.join(REPO_ROOT, 'node_modules', name), path.join(CONSUMER_DIR, 'node_modules', name));
        }
        expect(runTsc(REPO_ROOT, ['--emitDeclarationOnly', '--outDir', PACKAGE_DIR])).toBe('');
    }, TIMEOUT_MS);

    afterAll(() => rmSync(CONSUMER_DIR, { recursive: true, force: true }));

    it(
        'accept a plain discord.js client, and nothing else',
        () => {
            const errors = compile(`
                import type { ChatInputCommandInteraction, Client, Message } from 'discord.js';
                import { chatbot, gemini } from '@pookiesoft/bongbot-ai';

                export async function run(interaction: ChatInputCommandInteraction, message: Message, client: Client) {
                    const chat = chatbot.getData(gemini);
                    await interaction.editReply(await chat.execute(interaction, client));
                    await message.reply(await chat.executeLegacy(message, client));
                    // @ts-expect-error a number is not a client
                    await chat.execute(interaction, 5);
                }
            `);
            expect(errors).toEqual([]);
        },
        TIMEOUT_MS
    );
});

function compile(source: string) {
    writeFileSync(path.join(CONSUMER_DIR, 'bot.ts'), source);
    const output = runTsc(CONSUMER_DIR, ['--noEmit', '--strict', '--module', 'nodenext', '--types', 'node', 'bot.ts']);
    return output.split('\n').filter((line) => OWN_ERROR.test(line));
}

function runTsc(cwd: string, args: string[]) {
    return spawnSync(process.execPath, [TSC_PATH, ...args], { cwd, encoding: 'utf8' }).stdout;
}
