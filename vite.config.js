import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
  },
  build: {
    // Firebase Hosting serves the `build` directory (see firebase.json).
    outDir: 'build',
    // Keep the CSS readable by browsers older than Vite's default target.
    // Without this the minifier rewrites `(max-width: 600px)` in App.css as
    // `(width<=600px)`, which Safari before 16.4 and Chrome before 104
    // ignore, so those phones would get the desktop layout.
    cssTarget: ['chrome87', 'edge88', 'firefox78', 'safari14'],
    // Publish the license notices of the bundled packages (React, Firebase
    // and others) as build/licenses.md. The minifier strips them from the
    // bundle itself.
    license: { fileName: 'licenses.md' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
  },
});
