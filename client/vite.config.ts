import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` + HashRouter means the build works from any GitHub Pages path
// (https://user.github.io/orbit/) with zero server-side rewrite rules.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    // 5173/8787 are often taken by other local tools (Atom, etc.).
    port: Number(process.env.ORBIT_WEB_PORT || 5180),
    strictPort: false,
    host: true,
    // content/seed.json lives outside the client root (shared with the API).
    fs: { allow: ['..'] },
    proxy: {
      '/api': {
        target: process.env.ORBIT_API || 'http://localhost:8790',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
