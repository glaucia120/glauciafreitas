import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {injectSeoIntoHtml, resolveRouteSeo} from './server/seo.ts';
import type {DataStore} from './server/store.ts';
import {isArticlePubliclyVisible} from './server/store.ts';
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
      // Places the extracted CSS stylesheet link BEFORE the module script in
      // production HTML so the browser downloads and parses styles immediately.
      {
        name: 'prioritize-stylesheet-before-script',
        apply: 'build',
        transformIndexHtml: {
          order: 'post',
          handler(html: string): string {
            const cssLinks = html.match(/<link\s+rel="stylesheet"[^>]+href="\/assets\/[^"]+"[^>]*>/gi);
            if (!cssLinks || cssLinks.length === 0) return html;
            const scriptMatch = html.match(/<script\s+type="module"[^>]+src="\/assets\/[^"]+"[^>]*><\/script>/i);
            if (!scriptMatch || scriptMatch.index === undefined) return html;
            const firstCssIndex = html.indexOf(cssLinks[0]);
            if (firstCssIndex < scriptMatch.index) return html;
            let updated = html;
            for (const link of cssLinks) {
              updated = updated.replace(link, '');
            }
            const nextScriptIdx = updated.indexOf(scriptMatch[0]);
            if (nextScriptIdx === -1) return html;
            return (
              updated.slice(0, nextScriptIdx) +
              `${cssLinks.join('\n    ')}\n    ` +
              updated.slice(nextScriptIdx)
            );
          },
        },
      },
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
      // Generates dist/404.html (HTTP 404 on Vercel) and clean .html entry files
      // for every valid public/admin route so Vercel returns real HTTP 404 for
      // nonexistent URLs while serving all valid routes with HTTP 200.
      {
        name: 'generate-static-404-and-routes',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const indexPath = path.resolve(distDir, 'index.html');
          if (!fs.existsSync(indexPath)) {
            return;
          }
          const template = fs.readFileSync(indexPath, 'utf8');

          let store: DataStore = {
            books: INITIAL_BOOKS,
            categories: INITIAL_CATEGORIES,
            articles: INITIAL_ARTICLES,
            settings: INITIAL_SITE_SETTINGS,
            messages: [],
            adminCredential: null,
          };

          const storePath = path.resolve(rootDir, 'data/store.json');
          if (fs.existsSync(storePath)) {
            try {
              const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
              if (
                parsed &&
                Array.isArray(parsed.books) &&
                Array.isArray(parsed.categories) &&
                Array.isArray(parsed.articles)
              ) {
                store = {
                  ...store,
                  settings: parsed.settings || store.settings,
                  books: parsed.books,
                  categories: parsed.categories,
                  articles: parsed.articles,
                };
              }
            } catch {
              // Fall back to bundled content modules if store.json cannot be parsed
            }
          }

          // Write real custom 404.html for Vercel
          const notFoundSeo = resolveRouteSeo('/__not_found__', store);
          fs.writeFileSync(
            path.resolve(distDir, '404.html'),
            injectSeoIntoHtml(template, notFoundSeo),
            'utf8'
          );

          // Collect all valid routes dynamically
          const now = Date.now();
          const routes = new Set<string>([
            '/livros',
            '/categorias',
            '/artigos',
            '/sobre-glaucia-freitas',
            '/contato',
            '/politica-de-privacidade',
            '/termos-de-uso',
            '/mapa-do-site',
            '/admin',
          ]);
          for (const book of store.books) {
            if (book.status === 'published' && book.slug.trim()) {
              routes.add(`/livros/${book.slug.trim()}`);
            }
          }
          for (const cat of store.categories) {
            if (cat.slug.trim()) {
              routes.add(`/categorias/${cat.slug.trim()}`);
            }
          }
          for (const art of store.articles) {
            if (isArticlePubliclyVisible(art, now) && art.slug.trim()) {
              routes.add(`/artigos/${art.slug.trim()}`);
            }
          }

          for (const route of routes) {
            const rel = route.replace(/^\/+/, '');
            if (!rel || rel.includes('..')) continue;
            const targetFile = path.resolve(distDir, `${rel}.html`);
            if (!targetFile.startsWith(distDir + path.sep)) continue;
            fs.mkdirSync(path.dirname(targetFile), {recursive: true});
            const routeSeo = resolveRouteSeo(route, store);
            fs.writeFileSync(targetFile, injectSeoIntoHtml(template, routeSeo), 'utf8');
          }

          // Preload the home hero LCP image only on dist/index.html (never on 404/secondary routes)
          const heroPreloadTag =
            '<link rel="preload" as="image" href="/src/assets/images/hero_mountains_nature_1798147553005.jpg" fetchpriority="high" />';
          if (!template.includes(heroPreloadTag)) {
            fs.writeFileSync(
              indexPath,
              template.replace('</head>', `    ${heroPreloadTag}\n  </head>`),
              'utf8'
            );
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/scheduler/')
            ) {
              return 'react-vendor';
            }
          },
        },
      },
    },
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
