import { defineConfig } from 'vitest/config';
import { checkEnv } from './vite.config';

export default defineConfig(({ mode }) => {
  checkEnv(mode);
  return {
    test: {
      environment: 'jsdom',
      include: ['tests/unit/**/*.test.{ts,tsx}'],
    },
  };
});
