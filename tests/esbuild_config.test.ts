import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const BUNDLE_URL = new URL('../dist/index.js', import.meta.url).href;
const BUILD_TIMEOUT_MS = 60_000;
const TEMP_DIR = mkdtempSync(path.join(tmpdir(), 'ai-bundle-'));
const IMPORT_SCRIPT_PATH = path.join(TEMP_DIR, 'import_bundle.mjs');

describe('esbuild.config.mjs (library bundle)', () => {
    beforeAll(() => {
        execFileSync(process.execPath, ['esbuild.config.mjs', '--lib'], { cwd: REPO_ROOT, stdio: 'pipe' });
        writeFileSync(
            IMPORT_SCRIPT_PATH,
            `const { chatbot, gemini } = await import(${JSON.stringify(BUNDLE_URL)}); console.log(chatbot.getData(gemini).toJSON().name);`
        );
    }, BUILD_TIMEOUT_MS);

    afterAll(() => rmSync(TEMP_DIR, { recursive: true, force: true }));

    it('builds dist/index.js that imports under Node', () => {
        const output = execFileSync(process.execPath, [IMPORT_SCRIPT_PATH], { cwd: REPO_ROOT, encoding: 'utf8' });
        expect(output.trim()).toBe('chat');
    });
});
