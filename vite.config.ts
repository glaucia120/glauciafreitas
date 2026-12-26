import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {generateSitemapXml, OFFICIAL_SITE_ORIGIN} from './shared/sitemap.ts';
import {INITIAL_ARTICLES} from './src/data/articles.ts';
import {INITIAL_BOOKS} from './src/data/books.ts';
import {INITIAL_CATEGORIES} from './src/data/categories.ts';
import {INITIAL_SITE_SETTINGS} from './src/data/site.ts';

export default defineConfig(() => {
  const rootDir = import.meta.dirname;
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Automatically generates dist/sitemap.xml from the real project data on every
      // production build (ensuring Vercel static deploys always stay in sync with
      // server.ts /sitemap.xml without manual editing).
      {
        name: 'generate-sitemap-xml',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          let canonicalUrl = INITIAL_SITE_SETTINGS.canonical_url || OFFICIAL_SITE_ORIGIN;
          let books = INITIAL_BOOKS;
          let categories = INITIAL_CATEGORIES;
          let articles = INITIAL_ARTICLES;

          const storePath = path.resolve(rootDir, 'data/store.json');
          if (fs.existsSync(storePath)) {
            try {
              const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
              if (parsed && Array.isArray(parsed.books) && Array.isArray(parsed.categories) && Array.isArray(parsed.articles)) {
                canonicalUrl = parsed.settings?.canonical_url || canonicalUrl;
                books = parsed.books;
                categories = parsed.categories;
                articles = parsed.articles;
              }
            } catch {
              // Fall back to bundled content modules if store.json cannot be parsed
            }
          }

          const xml = generateSitemapXml({canonicalUrl, books, categories, articles});
          fs.writeFileSync(path.resolve(distDir, 'sitemap.xml'), xml, 'utf8');
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
