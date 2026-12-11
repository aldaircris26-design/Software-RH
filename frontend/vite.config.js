import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Todo lo que empiece con /api se manda al backend de Express
    proxy: { '/api': 'http://localhost:3000' },
  },
});
