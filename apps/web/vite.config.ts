import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages gibi alt dizinde (/qa-copilot/) yayın için QA_WEB_BASE=./ verilir; varsayılan davranış aynı kalır
  base: process.env['QA_WEB_BASE'] ?? '/',
  plugins: [react()],
  server: {
    port: 4173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
