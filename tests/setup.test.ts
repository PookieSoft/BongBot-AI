import { describe, it, expect } from 'vitest';

describe('test setup', () => {
    it('blocks HTTP requests that no test has mocked', async () => {
        await expect(fetch('https://example.com')).rejects.toThrow();
    });
});
