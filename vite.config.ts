import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { devRefreshPlugin } from './scripts/dev-refresh.mjs';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), devRefreshPlugin()],
  resolve: {
    alias: { '@': decodeURIComponent(new URL('./src', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1') }
  },
  server: {
    port: 3000,
    open: false
  }
});
