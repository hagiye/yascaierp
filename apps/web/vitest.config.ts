import { defineConfig,mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(viteConfig,defineConfig({
 // JSDOM suites share a development machine with PostgreSQL and Nest tests.
 // Bound worker contention instead of retrying or weakening async assertions.
 test:{maxWorkers:1},
}));
