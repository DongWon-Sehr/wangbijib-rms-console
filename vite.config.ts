import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * .env is the only source of settings: no fallback values in code. .env.example lists every key;
 * a key that has a sample value there is required, an empty one is optional (feature off).
 */
export function checkEnv(mode: string): void {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const missing = readFileSync('.env.example', 'utf8')
    .split('\n')
    .map((line) => /^(VITE_\w+)=(.*)$/.exec(line))
    .filter((m) => m && m[2] !== '' && !env[m[1]!])
    .map((m) => m![1]);
  if (missing.length) throw new Error(`Missing env: ${missing.join(', ')} - copy .env.example to .env and fill it in.`);
}

export default defineConfig(({ mode }) => {
  checkEnv(mode);
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
    },
  };
});
