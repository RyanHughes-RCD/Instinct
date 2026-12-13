import { defineConfig } from 'vitest/config';

// base './' keeps every asset path relative so the build works from
// https://<user>.github.io/<repo>/ on GitHub Pages.
export default defineConfig({
  base: './',
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
