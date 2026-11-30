import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` + HashRouter means the build works from any GitHub Pages path
// (https://user.github.io/orbit/) with zero server-side rewrite rules.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    // content/seed.json lives outside the client root (shared with the API).
    fs: { allow: ['..'] },
    proxy: {
      '/api': {
        target: process.env.ORBIT_API || 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
