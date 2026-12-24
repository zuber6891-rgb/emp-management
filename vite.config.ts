import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react()],
  define: {
    __APP_VERSION_CODE__: JSON.stringify(Number(process.env.VITE_APP_VERSION_CODE || '1')),
    __APP_VERSION_NAME__: JSON.stringify(process.env.VITE_APP_VERSION_NAME || '1.0.0'),
    __GITHUB_REPO__: JSON.stringify(process.env.VITE_GITHUB_REPO || ''),
  },
});
