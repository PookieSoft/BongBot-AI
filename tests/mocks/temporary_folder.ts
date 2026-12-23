import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';

/** a new folder that is deleted when the test ends */
export function createTemporaryFolder() {
    const folder = mkdtempSync(path.join(tmpdir(), 'bongbot-ai-'));
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
    return folder;
}
