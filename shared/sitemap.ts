import { isEligiblePublishedArticle } from './homeArticles.ts';
import type { Article, Book, Category } from './types.ts';

export const OFFICIAL_SITE_ORIGIN = 'https://glauciafreitas.vercel.app';

export interface SitemapSourceData {
  canonicalUrl?: string;
  books: Book[];
  categories: Category[];
  articles: Article[];
  nowMs?: number;
}

export interface SitemapUrlEntry {
  loc: string;
  lastmod?: string;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeOrigin(raw?: string): string {
  const candidate = (raw || OFFICIAL_SITE_ORIGIN).trim().replace(/\/+$/, '');
  if (/^https:\/\/[a-z0-9.-]+$/i.test(candidate)) {
    return candidate;
  }
  return OFFICIAL_SITE_ORIGIN;
}

/**
 * Formats an actual last-modification timestamp as YYYY-MM-DD (UTC).
 * Returns undefined if missing, invalid, or clearly not a real date.
 */
function formatLastModDate(updatedAt?: string | null): string | undefined {
  if (!updatedAt || typeof updatedAt !== 'string') return undefined;
  const trimmed = updatedAt.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return undefined;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Builds deduplicated, canonical, absolute sitemap entries strictly from
 * publicly available, indexable routes and real content records.
 */
export function buildSitemapEntries(data: SitemapSourceData): SitemapUrlEntry[] {
  const baseUrl = normalizeOrigin(data.canonicalUrl);
  const nowMs = data.nowMs ?? Date.now();
  const seen = new Set<string>();
  const entries: SitemapUrlEntry[] = [];

  const pushEntry = (path: string, updatedAt?: string | null) => {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const absoluteUrl = `${baseUrl}${normalizedPath}`;
    if (seen.has(absoluteUrl)) return;
    seen.add(absoluteUrl);
    const lastmod = formatLastModDate(updatedAt);
    entries.push(lastmod ? { loc: absoluteUrl, lastmod } : { loc: absoluteUrl });
  };

  // Core public, indexable routes (no admin, API, login, search, filters, or noindex pages)
  pushEntry('/');
  pushEntry('/artigos');
  pushEntry('/livros');
  pushEntry('/sobre-glaucia-freitas');
  pushEntry('/categorias');
  pushEntry('/contato');

  // Four (or more) editorial category pages — omit lastmod since categories have no reliable updated_at
  const sortedCategories = [...data.categories].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );
  for (const cat of sortedCategories) {
    const slug = (cat.slug || '').trim();
    if (!slug) continue;
    pushEntry(`/categorias/${encodeURIComponent(slug)}`);
  }

  // Published book pages (real updated_at formatted as YYYY-MM-DD when available)
  const publishedBooks = [...data.books]
    .filter((b) => b.status === 'published' && (b.slug || '').trim())
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
  for (const book of publishedBooks) {
    pushEntry(`/livros/${encodeURIComponent(book.slug.trim())}`, book.updated_at);
  }

  // Published (or elapsed scheduled) article pages — excludes drafts and future scheduled posts
  const publishedArticles = [...data.articles]
    .filter((a) => isEligiblePublishedArticle(a, nowMs) && (a.slug || '').trim())
    .sort((a, b) => {
      const ta = Date.parse(a.published_at || a.created_at || '') || 0;
      const tb = Date.parse(b.published_at || b.created_at || '') || 0;
      return tb - ta;
    });
  for (const article of publishedArticles) {
    // Only use real updated_at (never substitute published_at as lastmod)
    pushEntry(`/artigos/${encodeURIComponent(article.slug.trim())}`, article.updated_at);
  }

  return entries;
}

/**
 * Generates a valid Sitemap XML Protocol document using only <loc> and
 * real optional <lastmod>YYYY-MM-DD</lastmod> (no artificial changefreq/priority).
 */
export function generateSitemapXml(data: SitemapSourceData): string {
  const entries = buildSitemapEntries(data);
  const body = entries
    .map((entry) => {
      const locLine = `    <loc>${escapeXml(entry.loc)}</loc>`;
      if (entry.lastmod) {
        return `  <url>\n${locLine}\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>\n  </url>`;
      }
      return `  <url>\n${locLine}\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
