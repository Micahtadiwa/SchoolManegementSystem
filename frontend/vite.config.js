import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Transform the first screens as soon as the dev server starts, so the
    // first page load doesn't wait for them.
    warmup: {
      clientFiles: ['./src/main.jsx', './src/App.jsx', './src/pages/Auth/LoginPage.jsx', './src/pages/Dashboard/DashboardPage.jsx'],
    },
  },
});
