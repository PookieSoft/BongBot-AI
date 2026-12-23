import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        // keep Jest's behaviour: call history persists until a test clears it explicitly
        clearMocks: false,
        include: ['tests/**/*.test.ts'],
        setupFiles: ['./tests/setup.ts'],
        // shared CI reads test-results/junit.xml (Codecov test results)
        reporters: ['default', 'junit'],
        outputFile: { junit: './test-results/junit.xml' },
        coverage: {
            enabled: true,
            provider: 'v8',
            include: ['src/**/*.ts'],
            thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
            // shared CI reads coverage/coverage-summary.json (PR comment) and coverage/lcov.info (Codecov)
            reporter: ['text', 'text-summary', 'json', 'json-summary', 'lcov'],
            reportsDirectory: './coverage',
        },
    },
});
