import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import pkg from './package.json' with { type: 'json' };

const web = fileURLToPath(new URL('../web', import.meta.url));
const out = fileURLToPath(new URL('./dist', import.meta.url));

/**
 * Builds apps/web as is, with one swap: index.html boots src/main.tsx from this package,
 * which installs the native hooks (Face ID lock, haptics, status bar, splash) and then runs
 * the web app's own entry. No web install prompt or manifest in the app.
 */
const nativeEntry = (): Plugin => ({
  name: 'banana-native-entry',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html
      .replace('src="/src/main.tsx"', 'src="../mobile/src/main.tsx"')
      .replace(/\s*<link rel="manifest"[^>]*>/, ''),
  },
});

export default defineConfig({
  root: web,
  envDir: fileURLToPath(new URL('.', import.meta.url)), // .env.production points the app at the live API
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [nativeEntry(), react(), tailwindcss()],
  build: { outDir: out, emptyOutDir: true },
});
