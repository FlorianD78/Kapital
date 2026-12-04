import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` → dist/ classique ; `npm run build:single` → un seul fichier HTML autonome.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 2000,
    // version web (Vercel) : bibliothèques à part, mises en cache longtemps par le navigateur
    rollupOptions: mode === 'single' ? {} : { output: { manualChunks: (id: string) => (id.includes('node_modules') ? 'vendor' : undefined) } },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
}));
