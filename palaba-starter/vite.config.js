import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The app calls /api/...; in development the Express server (npm run server) answers.
    proxy: { '/api': 'http://localhost:3001' },
  },
})
