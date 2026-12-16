import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Scripts the interface itself does not use. Browsers still fetch them online, for example for a name.
const RARE_FONTS = /-(cyrillic|greek|vietnamese)/;

/** Writes sw.js with the list of built files, under a version that changes whenever they do. */
function serviceWorker() {
  return {
    name: 'sweety-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const publicDir = new URL('./public/', import.meta.url);
      const publicFiles = readdirSync(publicDir);
      const files = ['/', ...Object.keys(bundle).filter((name) => name !== 'index.html' && !RARE_FONTS.test(name)).map((name) => `/${name}`), ...publicFiles.map((name) => `/${name}`)];
      const version = createHash('sha256').update(files.join()).update(readFileSync(new URL('./index.html', import.meta.url)));
      for (const name of publicFiles) version.update(readFileSync(new URL(name, publicDir)));
      const source = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
    // Windows drives mounted in WSL do not report file changes, so poll there.
    watch: { usePolling: process.cwd().startsWith('/mnt/') },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{js,jsx}'],
    setupFiles: './src/test/setup.js',
    testTimeout: 20_000,
    // One shared worker: loading jsdom once per file is very slow on Windows drives under WSL.
    fileParallelism: false,
    isolate: false,
  },
});
