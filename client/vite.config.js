import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Use src/ as the project root so Vite loads src/index.html
  root: 'src',
  plugins: [react()],
  server: {
    port: 7001,
    strictPort: false,
    open: true,
  },
  preview: {
    port: 7001,
    strictPort: false,
  },
  publicDir: '../public',
  build: {
    // Output to ../dist relative to src root
    outDir: '../dist',
    emptyOutDir: true,
  }
});
