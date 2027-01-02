import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

// ms. The landing's tests model whole machines and go through the film step by step: a second or two each on a free
// core, but past vitest's own 5 and 10 s where a CI runner or a busy machine gives them less. A hook may build several.
const TEST_TIMEOUT = 30_000;
const HOOK_TIMEOUT = 60_000;

export default defineConfig({
    plugins: [react()],
    test: {
        environment: 'jsdom',
        globals: true,
        setupFiles: [],
        testTimeout: TEST_TIMEOUT,
        hookTimeout: HOOK_TIMEOUT,
        include: ['**/*.test.{ts,tsx}'],
        // e2e/ is the Playwright suite; it needs a server and a browser
        exclude: [...configDefaults.exclude, 'e2e/**'],
        alias: {
            '@': path.resolve(__dirname, './src'),
        },
    },
});
