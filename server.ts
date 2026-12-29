import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  isSafeExternalUrl,
  isSafeImageUrl,
  slugifyPtBr,
  type Article,
  type ArticleStatus,
  type Book,
  type BookPurchaseLink,
  type BookStatus,
  type ContactMessage,
  type PurchasePlatform,
  type SiteSettings,
} from './shared/types.ts';
import { sanitizeEditorialHtml } from './shared/sanitize.ts';
import { generateSitemapXml, OFFICIAL_SITE_ORIGIN } from './shared/sitemap.ts';
import {
  authenticateAdmin,
  checkLoginRateLimit,
  clearLoginRateLimit,
  extractBearerToken,
  getAuthStatus,
  requireAdmin,
  revokeSession,
  setupInitialAdmin,
  verifyRequestSession,
  type AuthedRequest,
} from './server/auth.ts';
import {
  resolveThirdSlotPreference,
  selectHomeFeaturedArticles,
} from './shared/homeArticles.ts';
import {
  computeEditorialRegistrySummary,
  filterEditorialRegistryItems,
  normalizeComparableUrl,
  type EditorialContentType,
} from './shared/editorialRegistry.ts';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
  applyEditorialLinkDecision,
  buildAssistedAiPromptTemplate,
  generatePreArticleReport,
  runEditorialLinkAudit,
  validateEditorialAnalysesStore,
  validateEditorialHistoryStore,
  validateEditorialLinksStore,
  type EditorialAnalysesStore,
  type EditorialHistoryStore,
  type EditorialLinkStatus,
  type EditorialLinksStore,
} from './shared/editorialArchitecture.ts';
import {
  EDITORIAL_LINK_CHANGES_SCHEMA_VERSION,
  applyLinkChangeWithHashCheck,
  assertPublishedTargetAllowed,
  evaluatePublishedWritePolicy,
  prepareLinkChangeFromProposal,
  resolveChangeTargetScope,
  revertLinkChangeWithHashCheck,
  reviewPreparedLinkChange,
  validateAndPrepareAssistedAiImport,
  validateEditorialLinkChangesStore,
  validateTargetFilePathInsideRoot,
  type EditorialLinkChangeMode,
  type EditorialLinkChangeTargetScope,
  type EditorialLinkChangesStore,
  type Phase3FixtureStore,
} from './shared/editorialLinkChanges.ts';
import { injectSeoIntoHtml, resolveRouteSeo } from './server/seo.ts';
import {
  applyPublishedLinkChangeDualFile,
  revertPublishedLinkChangeDualFile,
} from './server/publishedLinkWriter.ts';
import {
  EDITORIAL_BATCHES_SCHEMA_VERSION,
  applyBatchSelectionDecision,
  validateEditorialBatchesStore,
  type EditorialBatchesStore,
} from './shared/editorialBatches.ts';
import { executeApprovedBatchSequentially } from './server/publishedBatchRunner.ts';
import {
  invalidateStoreCache,
  isArticlePubliclyVisible,
  loadStore,
  readVersionedEditorialRegistry,
  saveStore,
} from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const PUBLIC_BOOKS_DIR = path.resolve(process.cwd(), 'public', 'images', 'books');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(PUBLIC_BOOKS_DIR)) {
  fs.mkdirSync(PUBLIC_BOOKS_DIR, { recursive: true });
}

const app = express();
app.set('trust proxy', 1);

// Basic security headers (avoid X-Frame-Options so iframe preview works cleanly)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '8mb' }));

// Contact rate limiting
const contactRate = new Map<string, { count: number; resetAt: number }>();
function allowContact(ip: string): boolean {
  const now = Date.now();
  const entry = contactRate.get(ip);
  if (!entry || entry.resetAt <= now) {
    contactRate.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 5) return false;
  entry.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanStringList(val: unknown, maxItems = 15, maxLen = 200): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => cleanText(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

const VALID_PLATFORMS: PurchasePlatform[] = [
  'amazon',
  'google_play',
  'ubook',
  'audible',
  'kiwify',
  'uiclap',
  'other',
];

function cleanPurchaseLinks(val: unknown): BookPurchaseLink[] {
  if (!Array.isArray(val)) return [];
  const result: BookPurchaseLink[] = [];
  for (const raw of val.slice(0, 20)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const url = cleanText(item.url, 500);
    if (!url || !isSafeExternalUrl(url)) continue;
    const rawPlatform = cleanText(item.platform, 30);
    const platform: PurchasePlatform = VALID_PLATFORMS.includes(rawPlatform as PurchasePlatform)
      ? (rawPlatform as PurchasePlatform)
      : 'other';
    const rawImage = cleanText(item.image_url, 500);
    const group = cleanText(item.group, 80);
    result.push({
      id: cleanText(item.id, 80) || `link-${crypto.randomUUID()}`,
      platform,
      platform_label: cleanText(item.platform_label, 80) || 'Loja',
      format: cleanText(item.format, 80) || 'Ver na loja',
      url,
      image_url: rawImage && isSafeImageUrl(rawImage) ? rawImage : '',
      ...(group ? { group } : {}),
    });
  }
  return result;
}

function validateImageBytes(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Serve uploaded images safely with path traversal confinement
app.get('/uploads/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
    res.status(404).end();
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(403).end();
    return;
  }
  if (!fs.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolved);
});

// Dynamic robots.txt
app.get('/robots.txt', (_req: Request, res: Response) => {
  const store = loadStore();
  const baseUrl = (store.settings.canonical_url || OFFICIAL_SITE_ORIGIN).replace(
    /\/+$/,
    ''
  );
  res
    .status(200)
    .setHeader('Content-Type', 'text/plain; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=3600')
    .send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        '',
      ].join('\n')
    );
});

// Dynamic XML sitemap
app.get('/sitemap.xml', (_req: Request, res: Response) => {
  const store = loadStore();
  const xml = generateSitemapXml({
    canonicalUrl: store.settings.canonical_url || OFFICIAL_SITE_ORIGIN,
    books: store.books,
    categories: store.categories,
    articles: store.articles,
  });

  res
    .status(200)
    .setHeader('Content-Type', 'application/xml; charset=utf-8')
    .setHeader('Cache-Control', 'public, max-age=300')
    .send(xml);
});

let lastHomeArticleIds: string[] = [];
let lastHomeArticleSlugs: string[] = [];

function pickNextHomeArticles(store: ReturnType<typeof loadStore>) {
  const now = Date.now();
  const selected = selectHomeFeaturedArticles(store.articles, store.categories, {
    nowMs: now,
    previousIds: lastHomeArticleIds,
    previousSlugs: lastHomeArticleSlugs,
  });
  lastHomeArticleIds = selected.map((a) => a.id);
  lastHomeArticleSlugs = selected.map((a) => a.slug);
  return selected;
}

// ========================
// PUBLIC API
// ========================
app.get('/api/public/site', (_req: Request, res: Response) => {
  const store = loadStore();
  const books = [...store.books]
    .filter((b) => b.status === 'published')
    .sort((a, b) => a.display_order - b.display_order);
  const categories = [...store.categories].sort((a, b) => a.display_order - b.display_order);
  const recentArticles = pickNextHomeArticles(store);

  res.json({
    settings: store.settings,
    categories,
    books,
    recentArticles,
  });
});

app.get('/api/public/books', (_req: Request, res: Response) => {
  const store = loadStore();
  const books = [...store.books]
    .filter((b) => b.status === 'published')
    .sort((a, b) => a.display_order - b.display_order);
  res.json({ books });
});

app.get('/api/public/books/:slug', (req: Request, res: Response) => {
  const store = loadStore();
  const slug = String(req.params.slug || '');
  const book = store.books.find((b) => b.slug === slug && b.status === 'published');
  if (!book) {
    res.status(404).json({ error: 'Livro não encontrado.' });
    return;
  }
  const otherBooks = [...store.books]
    .filter((b) => b.id !== book.id && b.status === 'published')
    .sort((a, b) => a.display_order - b.display_order);
  res.json({ book, otherBooks });
});

app.get('/api/public/articles', (req: Request, res: Response) => {
  const store = loadStore();
  const now = Date.now();
  const categorySlug = cleanText(req.query.categoria, 100);
  const search = cleanText(req.query.busca, 120).toLowerCase();

  let articles = store.articles.filter((a) => isArticlePubliclyVisible(a, now));

  if (categorySlug) {
    const cat = store.categories.find((c) => c.slug === categorySlug);
    if (cat) {
      articles = articles.filter((a) => a.category_id === cat.id);
    } else {
      articles = [];
    }
  }

  if (search) {
    articles = articles.filter(
      (a) =>
        a.title.toLowerCase().includes(search) ||
        a.excerpt.toLowerCase().includes(search) ||
        a.keywords.some((k) => k.toLowerCase().includes(search))
    );
  }

  articles.sort(
    (a, b) =>
      new Date(b.published_at || b.created_at).getTime() -
      new Date(a.published_at || a.created_at).getTime()
  );

  res.json({
    articles,
    categories: [...store.categories].sort((a, b) => a.display_order - b.display_order),
  });
});

app.get('/api/public/articles/:slug', (req: Request, res: Response) => {
  const store = loadStore();
  const now = Date.now();
  const slug = String(req.params.slug || '');
  const article = store.articles.find(
    (a) => a.slug === slug && isArticlePubliclyVisible(a, now)
  );
  if (!article) {
    res.status(404).json({ error: 'Artigo não encontrado.' });
    return;
  }
  const category = store.categories.find((c) => c.id === article.category_id) || null;
  const related = store.articles
    .filter((a) => a.id !== article.id && isArticlePubliclyVisible(a, now))
    .sort((a, b) => {
      const sameCatA = a.category_id === article.category_id ? 1 : 0;
      const sameCatB = b.category_id === article.category_id ? 1 : 0;
      if (sameCatA !== sameCatB) return sameCatB - sameCatA;
      return (
        new Date(b.published_at || b.created_at).getTime() -
        new Date(a.published_at || a.created_at).getTime()
      );
    })
    .slice(0, 3);

  res.json({ article, category, related });
});

app.post('/api/public/contact', (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!allowContact(ip)) {
    res
      .status(429)
      .json({ error: 'Muitas mensagens enviadas em pouco tempo. Tente novamente mais tarde.' });
    return;
  }

  const name = cleanText(req.body?.name, 120);
  const email = cleanText(req.body?.email, 160);
  const subject = cleanText(req.body?.subject, 160);
  const message = cleanText(req.body?.message, 3000);

  if (name.length < 2) {
    res.status(400).json({ error: 'Informe seu nome.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Informe um e-mail válido.' });
    return;
  }
  if (message.length < 10) {
    res.status(400).json({ error: 'Escreva uma mensagem com pelo menos 10 caracteres.' });
    return;
  }

  const store = loadStore();
  const entry: ContactMessage = {
    id: `msg-${crypto.randomUUID()}`,
    name,
    email,
    subject: subject || 'Contato pelo site',
    message,
    read: false,
    created_at: new Date().toISOString(),
  };
  store.messages.unshift(entry);
  saveStore(store);

  res.status(201).json({ ok: true, id: entry.id });
});

// ========================
// ADMIN AUTH API
// ========================
app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
  res.json(getAuthStatus());
});

app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
  const email = cleanText(req.body?.email, 160);
  const name = cleanText(req.body?.name, 120);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = setupInitialAdmin(email, name, password);
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ token: result.token, user: result.user });
});

app.post('/api/admin/auth/login', (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({
      error: 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.',
    });
    return;
  }
  const email = cleanText(req.body?.email, 160);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const result = authenticateAdmin(email, password);
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  clearLoginRateLimit(ip);
  res.json({ token: result.token, user: result.user });
});

app.get('/api/admin/auth/me', (req: Request, res: Response) => {
  const user = verifyRequestSession(req);
  if (!user) {
    res.status(401).json({ error: 'Não autenticado.' });
    return;
  }
  res.json({ user });
});

app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) revokeSession(token);
  res.json({ ok: true });
});

// ========================
// PROTECTED ADMIN API
// ========================
app.get('/api/admin/dashboard', requireAdmin, (_req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const totalBooks = store.books.length;
  const publishedBooks = store.books.filter((b) => b.status === 'published').length;
  const totalArticles = store.articles.length;
  const publishedArticles = store.articles.filter((a) => a.status === 'published').length;
  const draftArticles = store.articles.filter((a) => a.status === 'draft').length;
  const scheduledArticles = store.articles.filter((a) => a.status === 'scheduled').length;
  const unreadMessages = store.messages.filter((m) => !m.read).length;

  res.json({
    stats: {
      totalBooks,
      publishedBooks,
      totalArticles,
      publishedArticles,
      draftArticles,
      scheduledArticles,
      unreadMessages,
    },
    categories: store.categories,
  });
});

// Articles CRUD
app.get('/api/admin/articles', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const statusFilter = cleanText(req.query.status, 30);
  const categoryFilter = cleanText(req.query.category, 80);
  const search = cleanText(req.query.search, 120).toLowerCase();

  let list = [...store.articles];
  if (statusFilter && ['draft', 'published', 'scheduled'].includes(statusFilter)) {
    list = list.filter((a) => a.status === statusFilter);
  }
  if (categoryFilter) {
    list = list.filter((a) => a.category_id === categoryFilter);
  }
  if (search) {
    list = list.filter(
      (a) =>
        a.title.toLowerCase().includes(search) ||
        a.excerpt.toLowerCase().includes(search) ||
        a.slug.toLowerCase().includes(search)
    );
  }

  list.sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
  res.json({ articles: list, categories: store.categories });
});

app.post('/api/admin/articles', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const title = cleanText(req.body?.title, 200);
  if (!title) {
    res.status(400).json({ error: 'O título do artigo é obrigatório.' });
    return;
  }

  const rawSlug = cleanText(req.body?.slug, 180) || title;
  let slug = slugifyPtBr(rawSlug);
  if (!slug) slug = `artigo-${Date.now()}`;
  if (store.articles.some((a) => a.slug === slug)) {
    res.status(409).json({ error: 'Já existe um artigo com este slug.' });
    return;
  }

  const statusInput = cleanText(req.body?.status, 20);
  const status: ArticleStatus = ['draft', 'published', 'scheduled'].includes(statusInput)
    ? (statusInput as ArticleStatus)
    : 'draft';

  const now = new Date().toISOString();
  let publishedAt: string | null = null;
  if (status === 'published') {
    const provided = cleanText(req.body?.published_at, 40);
    publishedAt = provided && !Number.isNaN(new Date(provided).getTime()) ? new Date(provided).toISOString() : now;
  } else if (status === 'scheduled') {
    const provided = cleanText(req.body?.published_at, 40);
    if (!provided || Number.isNaN(new Date(provided).getTime())) {
      res.status(400).json({ error: 'Informe uma data e hora válidas para agendar.' });
      return;
    }
    publishedAt = new Date(provided).toISOString();
  }

  const categoryId = cleanText(req.body?.category_id, 80);
  const validCategory = store.categories.some((c) => c.id === categoryId)
    ? categoryId
    : store.categories[0]?.id || '';

  const featuredImage = cleanText(req.body?.featured_image_url, 500);
  const safeFeatured = featuredImage && isSafeImageUrl(featuredImage) ? featuredImage : '';

  const article: Article = {
    id: `art-${crypto.randomUUID()}`,
    title,
    subtitle: cleanText(req.body?.subtitle, 280),
    slug,
    excerpt: cleanText(req.body?.excerpt, 500),
    content: sanitizeEditorialHtml(typeof req.body?.content === 'string' ? req.body.content : ''),
    featured_image_url: safeFeatured,
    category_id: validCategory,
    author_name: cleanText(req.body?.author_name, 100) || 'Glaucia Freitas',
    published_at: publishedAt,
    status,
    seo_title: cleanText(req.body?.seo_title, 180) || `${title} | Glaucia Freitas`,
    seo_description: cleanText(req.body?.seo_description, 320),
    keywords: cleanStringList(req.body?.keywords, 12, 60),
    created_at: now,
    updated_at: now,
  };

  store.articles.unshift(article);
  saveStore(store);
  res.status(201).json({ article });
});

app.put('/api/admin/articles/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const id = String(req.params.id || '');
  const idx = store.articles.findIndex((a) => a.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Artigo não encontrado.' });
    return;
  }

  const current = store.articles[idx];
  const title = cleanText(req.body?.title, 200) || current.title;
  const rawSlug = cleanText(req.body?.slug, 180) || current.slug;
  const slug = slugifyPtBr(rawSlug) || current.slug;

  if (store.articles.some((a) => a.slug === slug && a.id !== id)) {
    res.status(409).json({ error: 'Já existe outro artigo com este slug.' });
    return;
  }

  const statusInput = cleanText(req.body?.status, 20);
  const status: ArticleStatus = ['draft', 'published', 'scheduled'].includes(statusInput)
    ? (statusInput as ArticleStatus)
    : current.status;

  let publishedAt: string | null = current.published_at;
  if (status === 'published') {
    const provided = cleanText(req.body?.published_at, 40);
    if (provided && !Number.isNaN(new Date(provided).getTime())) {
      publishedAt = new Date(provided).toISOString();
    } else if (!publishedAt) {
      publishedAt = new Date().toISOString();
    }
  } else if (status === 'scheduled') {
    const provided = cleanText(req.body?.published_at, 40);
    if (!provided || Number.isNaN(new Date(provided).getTime())) {
      res.status(400).json({ error: 'Informe uma data e hora válidas para agendar.' });
      return;
    }
    publishedAt = new Date(provided).toISOString();
  } else {
    publishedAt = null;
  }

  const categoryId = cleanText(req.body?.category_id, 80);
  const validCategory = store.categories.some((c) => c.id === categoryId)
    ? categoryId
    : current.category_id;

  const rawFeatured =
    typeof req.body?.featured_image_url === 'string'
      ? req.body.featured_image_url.trim()
      : current.featured_image_url;
  const featuredImage = rawFeatured && isSafeImageUrl(rawFeatured) ? rawFeatured : '';

  const updated: Article = {
    ...current,
    title,
    subtitle:
      typeof req.body?.subtitle === 'string' ? cleanText(req.body.subtitle, 280) : current.subtitle,
    slug,
    excerpt:
      typeof req.body?.excerpt === 'string' ? cleanText(req.body.excerpt, 500) : current.excerpt,
    content:
      typeof req.body?.content === 'string'
        ? sanitizeEditorialHtml(req.body.content)
        : current.content,
    featured_image_url: featuredImage,
    category_id: validCategory,
    author_name: cleanText(req.body?.author_name, 100) || current.author_name,
    published_at: publishedAt,
    status,
    seo_title:
      typeof req.body?.seo_title === 'string'
        ? cleanText(req.body.seo_title, 180)
        : current.seo_title,
    seo_description:
      typeof req.body?.seo_description === 'string'
        ? cleanText(req.body.seo_description, 320)
        : current.seo_description,
    keywords: Array.isArray(req.body?.keywords)
      ? cleanStringList(req.body.keywords, 12, 60)
      : current.keywords,
    updated_at: new Date().toISOString(),
  };

  store.articles[idx] = updated;
  saveStore(store);
  res.json({ article: updated });
});

app.delete('/api/admin/articles/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const id = String(req.params.id || '');
  const next = store.articles.filter((a) => a.id !== id);
  if (next.length === store.articles.length) {
    res.status(404).json({ error: 'Artigo não encontrado.' });
    return;
  }
  store.articles = next;
  saveStore(store);
  res.json({ ok: true });
});

// Books CRUD
app.get('/api/admin/books', requireAdmin, (_req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const books = [...store.books].sort((a, b) => a.display_order - b.display_order);
  res.json({ books });
});

app.post('/api/admin/books', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const title = cleanText(req.body?.title, 200);
  if (!title) {
    res.status(400).json({ error: 'O título do livro é obrigatório.' });
    return;
  }

  const slug = slugifyPtBr(cleanText(req.body?.slug, 180) || title);
  if (!slug || store.books.some((b) => b.slug === slug)) {
    res.status(409).json({ error: 'Já existe um livro com este slug.' });
    return;
  }

  const rawAmazon = cleanText(req.body?.amazon_url, 500);
  const rawGoogle = cleanText(req.body?.google_play_url, 500);
  if (rawAmazon && !isSafeExternalUrl(rawAmazon)) {
    res.status(400).json({ error: 'O link da Amazon precisa começar com https:// ou http://.' });
    return;
  }
  if (rawGoogle && !isSafeExternalUrl(rawGoogle)) {
    res
      .status(400)
      .json({ error: 'O link do Google Play Livros precisa começar com https:// ou http://.' });
    return;
  }

  const rawCover = cleanText(req.body?.cover_url, 500);
  const safeCover = rawCover && isSafeImageUrl(rawCover) ? rawCover : `/images/books/${slug}.jpg`;

  const themeInput = cleanText(req.body?.cover_theme, 20);
  const coverTheme: Book['cover_theme'] = ['forest', 'navy', 'sage'].includes(themeInput)
    ? (themeInput as Book['cover_theme'])
    : 'forest';

  const statusInput = cleanText(req.body?.status, 20);
  const status: BookStatus = statusInput === 'draft' ? 'draft' : 'published';

  const now = new Date().toISOString();
  const book: Book = {
    id: `book-${crypto.randomUUID()}`,
    title,
    subtitle: cleanText(req.body?.subtitle, 260),
    slug,
    category: cleanText(req.body?.category, 100) || 'Desenvolvimento pessoal',
    short_description: cleanText(req.body?.short_description, 400),
    commercial_description: cleanText(req.body?.commercial_description, 1500),
    content_presentation: cleanText(req.body?.content_presentation, 2500),
    themes: cleanStringList(req.body?.themes, 15, 100),
    target_audience: cleanStringList(req.body?.target_audience, 10, 260),
    reading_benefits: cleanStringList(req.body?.reading_benefits, 10, 260),
    cover_url: safeCover,
    cover_theme: coverTheme,
    amazon_url: rawAmazon,
    google_play_url: rawGoogle,
    purchase_links: cleanPurchaseLinks(req.body?.purchase_links),
    display_order: Number(req.body?.display_order) || store.books.length + 1,
    status,
    created_at: now,
    updated_at: now,
  };

  store.books.push(book);
  saveStore(store);
  res.status(201).json({ book });
});

app.put('/api/admin/books/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const id = String(req.params.id || '');
  const idx = store.books.findIndex((b) => b.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Livro não encontrado.' });
    return;
  }

  const current = store.books[idx];
  const title = cleanText(req.body?.title, 200) || current.title;
  const slug = slugifyPtBr(cleanText(req.body?.slug, 180) || current.slug) || current.slug;

  if (store.books.some((b) => b.slug === slug && b.id !== id)) {
    res.status(409).json({ error: 'Já existe outro livro com este slug.' });
    return;
  }

  const rawAmazon =
    typeof req.body?.amazon_url === 'string'
      ? req.body.amazon_url.trim()
      : current.amazon_url;
  const rawGoogle =
    typeof req.body?.google_play_url === 'string'
      ? req.body.google_play_url.trim()
      : current.google_play_url;

  if (rawAmazon && !isSafeExternalUrl(rawAmazon)) {
    res.status(400).json({ error: 'O link da Amazon precisa começar com https:// ou http://.' });
    return;
  }
  if (rawGoogle && !isSafeExternalUrl(rawGoogle)) {
    res
      .status(400)
      .json({ error: 'O link do Google Play Livros precisa começar com https:// ou http://.' });
    return;
  }

  const rawCover =
    typeof req.body?.cover_url === 'string' ? req.body.cover_url.trim() : current.cover_url;
  if (rawCover && !isSafeImageUrl(rawCover)) {
    res.status(400).json({ error: 'Endereço de imagem de capa inválido.' });
    return;
  }

  const themeInput = cleanText(req.body?.cover_theme, 20);
  const coverTheme: Book['cover_theme'] = ['forest', 'navy', 'sage'].includes(themeInput)
    ? (themeInput as Book['cover_theme'])
    : current.cover_theme;

  const statusInput = cleanText(req.body?.status, 20);
  const status: BookStatus = ['published', 'draft'].includes(statusInput)
    ? (statusInput as BookStatus)
    : current.status;

  const updated: Book = {
    ...current,
    title,
    subtitle:
      typeof req.body?.subtitle === 'string' ? cleanText(req.body.subtitle, 260) : current.subtitle,
    slug,
    category:
      typeof req.body?.category === 'string'
        ? cleanText(req.body.category, 100) || current.category
        : current.category,
    short_description:
      typeof req.body?.short_description === 'string'
        ? cleanText(req.body.short_description, 400)
        : current.short_description,
    commercial_description:
      typeof req.body?.commercial_description === 'string'
        ? cleanText(req.body.commercial_description, 1500)
        : current.commercial_description,
    content_presentation:
      typeof req.body?.content_presentation === 'string'
        ? cleanText(req.body.content_presentation, 2500)
        : current.content_presentation,
    editorial_sections: current.editorial_sections,
    themes: Array.isArray(req.body?.themes)
      ? cleanStringList(req.body.themes, 15, 100)
      : current.themes,
    target_audience: Array.isArray(req.body?.target_audience)
      ? cleanStringList(req.body.target_audience, 10, 260)
      : current.target_audience,
    reading_benefits: Array.isArray(req.body?.reading_benefits)
      ? cleanStringList(req.body.reading_benefits, 10, 260)
      : current.reading_benefits,
    cover_url: rawCover,
    cover_theme: coverTheme,
    amazon_url: rawAmazon,
    google_play_url: rawGoogle,
    purchase_links: Array.isArray(req.body?.purchase_links)
      ? cleanPurchaseLinks(req.body.purchase_links)
      : current.purchase_links || [],
    display_order:
      Number.isFinite(Number(req.body?.display_order)) && Number(req.body?.display_order) > 0
        ? Math.floor(Number(req.body.display_order))
        : current.display_order,
    status,
    updated_at: new Date().toISOString(),
  };

  store.books[idx] = updated;
  saveStore(store);
  res.json({ book: updated });
});

app.delete('/api/admin/books/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const id = String(req.params.id || '');
  const next = store.books.filter((b) => b.id !== id);
  if (next.length === store.books.length) {
    res.status(404).json({ error: 'Livro não encontrado.' });
    return;
  }
  store.books = next;
  saveStore(store);
  res.json({ ok: true });
});

// Site settings
app.get('/api/admin/settings', requireAdmin, (_req: AuthedRequest, res: Response) => {
  const store = loadStore();
  res.json({ settings: store.settings });
});

app.put('/api/admin/settings', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const cur = store.settings;

  const validateOptionalUrl = (val: unknown, fallback: string): string | null => {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim();
    if (!trimmed) return '';
    return isSafeExternalUrl(trimmed) ? trimmed : null;
  };

  const canonical = validateOptionalUrl(req.body?.canonical_url, cur.canonical_url);
  const instagram = validateOptionalUrl(req.body?.social_instagram, cur.social_instagram);
  const facebook = validateOptionalUrl(req.body?.social_facebook, cur.social_facebook);
  const youtube = validateOptionalUrl(req.body?.social_youtube, cur.social_youtube);
  const linkedin = validateOptionalUrl(req.body?.social_linkedin, cur.social_linkedin);

  if (
    canonical === null ||
    instagram === null ||
    facebook === null ||
    youtube === null ||
    linkedin === null
  ) {
    res.status(400).json({ error: 'Todos os links devem começar com https:// ou http://.' });
    return;
  }

  const rawAuthorPhoto =
    typeof req.body?.author_photo_url === 'string'
      ? req.body.author_photo_url.trim()
      : cur.author_photo_url;
  const rawOg =
    typeof req.body?.default_og_image_url === 'string'
      ? req.body.default_og_image_url.trim()
      : cur.default_og_image_url;

  if ((rawAuthorPhoto && !isSafeImageUrl(rawAuthorPhoto)) || (rawOg && !isSafeImageUrl(rawOg))) {
    res.status(400).json({ error: 'Endereço de imagem inválido.' });
    return;
  }

  const contactEmail =
    typeof req.body?.contact_email === 'string'
      ? req.body.contact_email.trim().slice(0, 160)
      : cur.contact_email;
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    res.status(400).json({ error: 'E-mail de contato inválido.' });
    return;
  }

  const updated: SiteSettings = {
    brand_name: cleanText(req.body?.brand_name, 120) || cur.brand_name,
    slogan: cleanText(req.body?.slogan, 200) || cur.slogan,
    institutional_description:
      typeof req.body?.institutional_description === 'string'
        ? cleanText(req.body.institutional_description, 800)
        : cur.institutional_description,
    contact_email: contactEmail,
    canonical_url: canonical || cur.canonical_url,
    author_photo_url: rawAuthorPhoto,
    social_instagram: instagram,
    social_facebook: facebook,
    social_youtube: youtube,
    social_linkedin: linkedin,
    seo_default_title:
      typeof req.body?.seo_default_title === 'string'
        ? cleanText(req.body.seo_default_title, 160)
        : cur.seo_default_title,
    seo_default_description:
      typeof req.body?.seo_default_description === 'string'
        ? cleanText(req.body.seo_default_description, 300)
        : cur.seo_default_description,
    default_og_image_url: rawOg,
    updated_at: new Date().toISOString(),
  };

  store.settings = updated;
  saveStore(store);
  res.json({ settings: updated });
});

// Contact messages inbox
app.get('/api/admin/messages', requireAdmin, (_req: AuthedRequest, res: Response) => {
  const store = loadStore();
  res.json({ messages: store.messages });
});

app.patch('/api/admin/messages/:id/read', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const id = String(req.params.id || '');
  const msg = store.messages.find((m) => m.id === id);
  if (!msg) {
    res.status(404).json({ error: 'Mensagem não encontrada.' });
    return;
  }
  msg.read = Boolean(req.body?.read ?? true);
  saveStore(store);
  res.json({ message: msg });
});

app.delete('/api/admin/messages/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const id = String(req.params.id || '');
  const next = store.messages.filter((m) => m.id !== id);
  if (next.length === store.messages.length) {
    res.status(404).json({ error: 'Mensagem não encontrada.' });
    return;
  }
  store.messages = next;
  saveStore(store);
  res.json({ ok: true });
});

// Secure image upload (JSON base64 dataUrl validated by magic bytes, max 5MB)
app.post('/api/admin/upload', requireAdmin, (req: AuthedRequest, res: Response) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    res.status(400).json({ error: 'Formato inválido. Envie uma imagem JPG, PNG ou WebP.' });
    return;
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'A imagem deve ter no máximo 5 MB.' });
    return;
  }

  const detected = validateImageBytes(buffer);
  if (!detected) {
    res.status(400).json({ error: 'Conteúdo de arquivo não corresponde a uma imagem válida.' });
    return;
  }

  const filename = `${crypto.randomUUID()}.${detected}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Caminho de arquivo inválido.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  res.status(201).json({ url: `/uploads/${filename}` });
});

// ========================
// EDITORIAL REGISTRY (Phase 1 — Protected)
// ========================
const VALID_EDITORIAL_TYPES: readonly EditorialContentType[] = [
  'page',
  'category',
  'article',
  'book',
];

app.get('/api/admin/editorial-registry', requireAdmin, (req: AuthedRequest, res: Response) => {
  const store = loadStore();
  const { state, validation, sourceFile } = readVersionedEditorialRegistry(store);
  const filtered = filterEditorialRegistryItems(state.items, {
    type: cleanText(req.query.type, 30),
    categoryId: cleanText(req.query.categoryId, 80),
    status: cleanText(req.query.status, 30),
    search: cleanText(req.query.search, 160),
  });
  const summary = computeEditorialRegistrySummary(state);

  res.json({
    schemaVersion: state.schemaVersion ?? 1,
    sourceFile,
    items: filtered,
    summary,
    lastSyncReport: state.lastSyncReport,
    validation: {
      valid: validation.valid,
      errors: validation.errors,
      warnings: validation.warnings,
    },
    categories: store.categories,
  });
});

app.get(
  '/api/admin/editorial-registry/by-type/:type',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const rawType = cleanText(req.params.type, 30);
    if (!VALID_EDITORIAL_TYPES.includes(rawType as EditorialContentType)) {
      res.status(400).json({ error: 'Tipo de conteúdo inválido.' });
      return;
    }
    const store = loadStore();
    const { state } = readVersionedEditorialRegistry(store);
    const items = state.items.filter((item) => item.type === rawType);
    res.json({ type: rawType, items });
  }
);

app.get(
  '/api/admin/editorial-registry/by-category/:categoryId',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const categoryId = cleanText(req.params.categoryId, 80);
    if (!categoryId) {
      res.status(400).json({ error: 'Identificador de categoria inválido.' });
      return;
    }
    const store = loadStore();
    const category = store.categories.find((c) => c.id === categoryId) || null;
    if (!category) {
      res.status(404).json({ error: 'Categoria não encontrada.' });
      return;
    }
    const { state } = readVersionedEditorialRegistry(store);
    const items = state.items.filter((item) => item.categoryId === categoryId);
    res.json({ category, items });
  }
);

app.get(
  '/api/admin/editorial-registry/by-url',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const rawUrl = cleanText(req.query.url, 500);
    if (!rawUrl) {
      res.status(400).json({ error: 'Informe o parâmetro url.' });
      return;
    }
    const target = normalizeComparableUrl(rawUrl);
    const store = loadStore();
    const { state } = readVersionedEditorialRegistry(store);
    const item = state.items.find(
      (entry) => normalizeComparableUrl(entry.canonicalUrl) === target
    );
    if (!item) {
      res.status(404).json({ error: 'Conteúdo não encontrado para a URL informada.' });
      return;
    }
    res.json({ item });
  }
);

app.get(
  '/api/admin/editorial-registry/sync/report',
  requireAdmin,
  (_req: AuthedRequest, res: Response) => {
    const store = loadStore();
    const { state, validation, sourceFile } = readVersionedEditorialRegistry(store);
    res.json({
      schemaVersion: state.schemaVersion ?? 1,
      sourceFile,
      lastSyncedAt: state.lastSyncedAt,
      report: state.lastSyncReport,
      validation: {
        valid: validation.valid,
        errors: validation.errors,
        warnings: validation.warnings,
      },
    });
  }
);

app.post(
  '/api/admin/editorial-registry/sync',
  requireAdmin,
  (_req: AuthedRequest, res: Response) => {
    res.status(409).json({
      error:
        'A sincronização do Registro Editorial não grava arquivos pelo navegador. Execute "npm run registry:sync" localmente, revise o diff e faça commit no GitHub.',
    });
  }
);

app.get(
  '/api/admin/editorial-registry/:id',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const id = cleanText(req.params.id, 120);
    const store = loadStore();
    const { state } = readVersionedEditorialRegistry(store);
    const item = state.items.find((entry) => entry.id === id);
    if (!item) {
      res.status(404).json({ error: 'Registro editorial não encontrado.' });
      return;
    }
    res.json({ item });
  }
);

// ========================
// EDITORIAL ARCHITECTURE & INTERNAL LINKS (Phase 2 — Protected)
// ========================
const ARCH_DATA_DIR = path.resolve(process.cwd(), 'data');
const ARCH_LINKS_PATH = path.resolve(ARCH_DATA_DIR, 'editorial-links.json');
const ARCH_ANALYSES_PATH = path.resolve(ARCH_DATA_DIR, 'editorial-analyses.json');
const ARCH_HISTORY_PATH = path.resolve(ARCH_DATA_DIR, 'editorial-link-history.json');

function readArchJson<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

function writeArchJsonAtomic(filePath: string, payload: unknown): void {
  const resolved = path.resolve(filePath);
  if (!validateTargetFilePathInsideRoot(ARCH_DATA_DIR, resolved, path.sep)) {
    throw new Error('Operação bloqueada: caminho de destino fora do diretório de dados autorizado.');
  }
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const tempPath = `${resolved}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, resolved);
}

function buildEditorialArchitecturePayload(store: ReturnType<typeof loadStore>) {
  const { state: registry } = readVersionedEditorialRegistry(store);
  const linksStore = readArchJson<EditorialLinksStore>(ARCH_LINKS_PATH, {
    schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
    rules: DEFAULT_EDITORIAL_LINK_RULES,
    links: [],
    lastAuditAt: null,
    lastAuditSummary: null,
  });
  const analysesStore = readArchJson<EditorialAnalysesStore>(ARCH_ANALYSES_PATH, {
    schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
    analyses: [],
  });
  const historyStore = readArchJson<EditorialHistoryStore>(ARCH_HISTORY_PATH, {
    schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
    events: [],
  });

  const vLinks = validateEditorialLinksStore(linksStore, registry);
  const vAnalyses = validateEditorialAnalysesStore(analysesStore, registry);
  const vHistory = validateEditorialHistoryStore(historyStore);

  const audit = runEditorialLinkAudit({
    registry,
    articles: store.articles,
    categories: store.categories,
    books: store.books,
    links: Array.isArray(linksStore.links) ? linksStore.links : [],
    rules: linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES,
  });

  const errors = [...vLinks.errors, ...vAnalyses.errors, ...vHistory.errors];
  const warnings = [...vLinks.warnings, ...vAnalyses.warnings, ...vHistory.warnings];

  return {
    linksStore,
    analysesStore,
    historyStore,
    audit,
    validation: {
      valid: errors.length === 0,
      errors,
      warnings,
    },
    registry,
    sourceFiles: {
      links: 'data/editorial-links.json',
      analyses: 'data/editorial-analyses.json',
      history: 'data/editorial-link-history.json',
    },
  };
}

app.get(
  '/api/admin/editorial-architecture',
  requireAdmin,
  (_req: AuthedRequest, res: Response) => {
    try {
      const store = loadStore();
      res.json(buildEditorialArchitecturePayload(store));
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? `Erro ao ler arquitetura editorial: ${err.message}`
            : 'Erro ao ler arquitetura editorial.',
      });
    }
  }
);

const ALLOWED_HUMAN_DECISIONS: ReadonlyArray<
  Extract<EditorialLinkStatus, 'approved' | 'rejected' | 'deferred' | 'pending_review'>
> = ['approved', 'rejected', 'deferred', 'pending_review'];

app.post(
  '/api/admin/editorial-architecture/links/:id/decision',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const linkId = cleanText(req.params.id, 180);
    const rawStatus = cleanText(req.body?.status, 30);
    const notes = typeof req.body?.notes === 'string' ? cleanText(req.body.notes, 600) : undefined;

    if (!linkId) {
      res.status(400).json({ error: 'Identificador de relação inválido.' });
      return;
    }
    if (
      !ALLOWED_HUMAN_DECISIONS.includes(
        rawStatus as Extract<
          EditorialLinkStatus,
          'approved' | 'rejected' | 'deferred' | 'pending_review'
        >
      )
    ) {
      res.status(400).json({ error: 'Decisão editorial inválida.' });
      return;
    }

    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const linksStore = readArchJson<EditorialLinksStore>(ARCH_LINKS_PATH, {
        schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
        rules: DEFAULT_EDITORIAL_LINK_RULES,
        links: [],
        lastAuditAt: null,
        lastAuditSummary: null,
      });
      const historyStore = readArchJson<EditorialHistoryStore>(ARCH_HISTORY_PATH, {
        schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
        events: [],
      });

      const applied = applyEditorialLinkDecision({
        linksStore,
        historyStore,
        linkId,
        nextStatus: rawStatus as Extract<
          EditorialLinkStatus,
          'approved' | 'rejected' | 'deferred' | 'pending_review'
        >,
        notes,
      });

      const vLinks = validateEditorialLinksStore(applied.linksStore, registry);
      const vHistory = validateEditorialHistoryStore(applied.historyStore);
      if (!vLinks.valid || !vHistory.valid) {
        res.status(400).json({
          error: 'Validação falhou antes da gravação.',
          details: [...vLinks.errors, ...vHistory.errors],
        });
        return;
      }

      writeArchJsonAtomic(ARCH_LINKS_PATH, applied.linksStore);
      writeArchJsonAtomic(ARCH_HISTORY_PATH, applied.historyStore);

      res.json({
        updatedLink: applied.updatedLink,
        ...buildEditorialArchitecturePayload(store),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao registrar decisão editorial.';
      const statusCode = message.includes('não encontrada')
        ? 404
        : message.includes('já implementados')
          ? 409
          : 400;
      res.status(statusCode).json({ error: message });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/pre-article-report',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const title = cleanText(req.body?.title, 200);
    const topic = cleanText(req.body?.topic, 260);
    const categoryId = cleanText(req.body?.categoryId, 80);
    const keywords = cleanStringList(req.body?.keywords, 20, 60);

    if (!title && !topic) {
      res.status(400).json({ error: 'Informe ao menos um título ou tema para análise.' });
      return;
    }

    const store = loadStore();
    const { state: registry } = readVersionedEditorialRegistry(store);
    const report = generatePreArticleReport({
      input: {
        title,
        topic: topic || title,
        categoryId: categoryId || store.categories[0]?.id || '',
        keywords,
      },
      registry,
      articles: store.articles,
      categories: store.categories,
      books: store.books,
    });
    const aiPrompt = buildAssistedAiPromptTemplate({
      report,
      articles: store.articles,
      books: store.books,
    });

    res.json({ report, aiPrompt });
  }
);

app.post(
  '/api/admin/editorial-architecture/audit',
  requireAdmin,
  (_req: AuthedRequest, res: Response) => {
    try {
      const store = loadStore();
      res.json({
        readOnly: true,
        note: 'Auditoria executada em memória (somente leitura). Para atualizar os arquivos JSON versionados, execute "npm run links:audit" localmente.',
        ...buildEditorialArchitecturePayload(store),
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? `Erro ao executar auditoria: ${err.message}`
            : 'Erro ao executar auditoria.',
      });
    }
  }
);

// ========================
// CONTROLLED LINK CHANGES & ASSISTED AI IMPORT (Phase 3 — Protected, Fixture Mode)
// ========================
const ARCH_CHANGES_PATH = path.resolve(ARCH_DATA_DIR, 'editorial-link-changes.json');
const ARCH_FIXTURES_PATH = path.resolve(ARCH_DATA_DIR, 'phase3-fixture-articles.json');

function readPhase3Stores() {
  const changesStore = readArchJson<EditorialLinkChangesStore>(ARCH_CHANGES_PATH, {
    schemaVersion: EDITORIAL_LINK_CHANGES_SCHEMA_VERSION,
    fixtureMode: true,
    changes: [],
    history: [],
  });
  const fixturesStore = readArchJson<Phase3FixtureStore>(ARCH_FIXTURES_PATH, {
    schemaVersion: EDITORIAL_LINK_CHANGES_SCHEMA_VERSION,
    fixtureNotice: 'Fixtures de teste da Fase 3.',
    articles: [],
  });
  return { changesStore, fixturesStore };
}

function getActivePublishedWritePolicy() {
  return evaluatePublishedWritePolicy({
    ENABLE_PUBLISHED_ARTICLE_LINK_WRITES: process.env.ENABLE_PUBLISHED_ARTICLE_LINK_WRITES,
    PILOT_ARTICLE_ID: process.env.PILOT_ARTICLE_ID,
  });
}

function buildPhase3Payload(store: ReturnType<typeof loadStore>) {
  const { state: registry } = readVersionedEditorialRegistry(store);
  const { changesStore, fixturesStore } = readPhase3Stores();
  const validation = validateEditorialLinkChangesStore(changesStore, registry);
  return {
    changesStore,
    fixturesStore,
    publishedPolicy: getActivePublishedWritePolicy(),
    validation,
    sourceFiles: {
      changes: 'data/editorial-link-changes.json',
      fixtures: 'data/phase3-fixture-articles.json',
      publishedSource: 'src/data/articles.ts',
      localStoreMirror: 'data/store.json',
    },
  };
}

app.get(
  '/api/admin/editorial-architecture/changes',
  requireAdmin,
  (_req: AuthedRequest, res: Response) => {
    try {
      const store = loadStore();
      res.json(buildPhase3Payload(store));
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? `Erro ao carregar alterações controladas: ${err.message}`
            : 'Erro ao carregar alterações controladas.',
      });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/changes/prepare',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const linkId = cleanText(req.body?.linkId, 180);
    const rawTargetScope = cleanText(req.body?.targetScope, 20);
    const targetScope: EditorialLinkChangeTargetScope =
      rawTargetScope === 'published' ? 'published' : 'fixture';
    const fixtureArticleId = cleanText(req.body?.fixtureArticleId, 120);
    const requestedArticleId = cleanText(req.body?.articleId, 120);
    const rawMode = cleanText(req.body?.preferredMode, 30);
    const preferredMode: EditorialLinkChangeMode | undefined =
      rawMode === 'anchor_wrap' || rawMode === 'paragraph_append' ? rawMode : undefined;
    const anchorOverride =
      typeof req.body?.anchorOverride === 'string'
        ? cleanText(req.body.anchorOverride, 160)
        : undefined;
    const justification =
      typeof req.body?.justification === 'string'
        ? cleanText(req.body.justification, 600)
        : undefined;

    if (!linkId) {
      res.status(400).json({ error: 'Informe a proposta aprovada.' });
      return;
    }

    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const linksStore = readArchJson<EditorialLinksStore>(ARCH_LINKS_PATH, {
        schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
        rules: DEFAULT_EDITORIAL_LINK_RULES,
        links: [],
        lastAuditAt: null,
        lastAuditSummary: null,
      });
      const proposal = linksStore.links.find((l) => l.id === linkId);
      if (!proposal) {
        res.status(404).json({ error: 'Proposta de link não encontrada.' });
        return;
      }

      const { changesStore, fixturesStore } = readPhase3Stores();

      let preparedResult: ReturnType<typeof prepareLinkChangeFromProposal>;

      if (targetScope === 'published') {
        const policy = getActivePublishedWritePolicy();
        const targetArticleId = requestedArticleId || proposal.sourceId;
        const gate = assertPublishedTargetAllowed({
          policy,
          articleId: targetArticleId,
          targetScope: 'published',
        });
        if (!gate.allowed) {
          res.status(gate.statusCode).json({ error: gate.reason });
          return;
        }
        if (targetArticleId !== proposal.sourceId) {
          res.status(400).json({
            error:
              'Para artigos publicados, o artigo de origem deve corresponder exatamente ao sourceId da proposta aprovada.',
          });
          return;
        }

        const publishedArticle = store.articles.find(
          (a) => a.id === targetArticleId && a.status === 'published'
        );
        if (!publishedArticle) {
          res.status(404).json({ error: 'Artigo publicado não encontrado.' });
          return;
        }

        preparedResult = prepareLinkChangeFromProposal({
          proposal,
          articleHtml: publishedArticle.content,
          registry,
          rules: linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES,
          existingChanges: changesStore.changes,
          preferredMode,
          anchorOverride,
          justification,
          targetScope: 'published',
          pilotAuthorized: true,
          fixtureOnly: false,
        });
      } else {
        if (!fixtureArticleId) {
          res.status(400).json({ error: 'Informe o conteúdo fixture de destino.' });
          return;
        }
        const fixtureArticle = fixturesStore.articles.find((a) => a.id === fixtureArticleId);
        if (!fixtureArticle) {
          res.status(404).json({
            error: 'Conteúdo fixture de teste não encontrado.',
          });
          return;
        }

        preparedResult = prepareLinkChangeFromProposal({
          proposal: { ...proposal, sourceId: fixtureArticle.id },
          articleHtml: fixtureArticle.content,
          registry,
          rules: linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES,
          existingChanges: changesStore.changes,
          preferredMode,
          anchorOverride,
          justification,
          targetScope: 'fixture',
          pilotAuthorized: false,
          fixtureOnly: true,
        });
      }

      const { change, event } = preparedResult;
      const nextChangesStore: EditorialLinkChangesStore = {
        ...changesStore,
        fixtureMode: targetScope === 'fixture' ? changesStore.fixtureMode : true,
        changes: [change, ...changesStore.changes],
        history: [event, ...changesStore.history],
      };

      const validation = validateEditorialLinkChangesStore(nextChangesStore, registry);
      if (!validation.valid) {
        res.status(400).json({
          error: 'Validação falhou antes da gravação.',
          details: validation.errors,
        });
        return;
      }

      writeArchJsonAtomic(ARCH_CHANGES_PATH, nextChangesStore);
      res.status(201).json({
        createdChange: change,
        ...buildPhase3Payload(store),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Erro ao preparar alteração controlada.',
      });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/changes/:id/review',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const changeId = cleanText(req.params.id, 220);
    const decision = cleanText(req.body?.decision, 20);
    const notes = typeof req.body?.notes === 'string' ? cleanText(req.body.notes, 600) : undefined;

    if (!changeId || (decision !== 'approved' && decision !== 'rejected')) {
      res.status(400).json({ error: 'Decisão individual inválida (use approved ou rejected).' });
      return;
    }

    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const { changesStore } = readPhase3Stores();
      const reviewed = reviewPreparedLinkChange({
        store: changesStore,
        changeId,
        decision,
        notes,
      });
      const validation = validateEditorialLinkChangesStore(reviewed.store, registry);
      if (!validation.valid) {
        res.status(400).json({ error: 'Validação falhou.', details: validation.errors });
        return;
      }
      writeArchJsonAtomic(ARCH_CHANGES_PATH, reviewed.store);
      res.json({
        updatedChange: reviewed.updated,
        ...buildPhase3Payload(store),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao revisar alteração.';
      res.status(msg.includes('não encontrada') ? 404 : 400).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/changes/:id/apply',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const changeId = cleanText(req.params.id, 220);
    if (!changeId) {
      res.status(400).json({ error: 'Identificador de alteração inválido.' });
      return;
    }

    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const { changesStore, fixturesStore } = readPhase3Stores();
      const targetChange = changesStore.changes.find((c) => c.id === changeId);
      if (!targetChange) {
        res.status(404).json({ error: 'Alteração editorial não encontrada.' });
        return;
      }

      const scope = resolveChangeTargetScope(targetChange);
      if (scope === 'published') {
        const policy = getActivePublishedWritePolicy();
        const gate = assertPublishedTargetAllowed({
          policy,
          articleId: targetChange.articleId,
          targetScope: 'published',
        });
        if (!gate.allowed) {
          res.status(gate.statusCode).json({ error: gate.reason });
          return;
        }
        const linksStore = readArchJson<EditorialLinksStore>(ARCH_LINKS_PATH, {
          schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
          rules: DEFAULT_EDITORIAL_LINK_RULES,
          links: [],
          lastAuditAt: null,
          lastAuditSummary: null,
        });
        const dualRes = applyPublishedLinkChangeDualFile({
          rootDir: process.cwd(),
          changeId,
          registry,
          rules: linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES,
          onAfterFilesChanged: invalidateStoreCache,
        });
        if (!dualRes.ok) {
          res.status(dualRes.statusCode).json({
            error: dualRes.reason,
            recovered: dualRes.recovered,
            ...buildPhase3Payload(loadStore()),
          });
          return;
        }
        res.json({
          updatedChange: dualRes.updated,
          beforeFileHashes: dualRes.beforeFileHashes,
          afterFileHashes: dualRes.afterFileHashes,
          ...buildPhase3Payload(loadStore()),
        });
        return;
      }

      const fixtureIdx = fixturesStore.articles.findIndex((a) => a.id === targetChange.articleId);
      if (fixtureIdx === -1) {
        res.status(404).json({ error: 'Conteúdo fixture associado não encontrado.' });
        return;
      }

      const result = applyLinkChangeWithHashCheck({
        store: changesStore,
        changeId,
        currentArticleHtml: fixturesStore.articles[fixtureIdx].content,
      });

      const validation = validateEditorialLinkChangesStore(result.store, registry);
      if (!validation.valid) {
        res.status(400).json({ error: 'Validação falhou.', details: validation.errors });
        return;
      }

      // Persist conflict log even when aborted, without touching fixture HTML
      if (!result.ok) {
        if (result.store !== changesStore) {
          writeArchJsonAtomic(ARCH_CHANGES_PATH, result.store);
        }
        res.status(result.statusCode).json({
          error: result.reason,
          ...buildPhase3Payload(store),
        });
        return;
      }

      const nextFixtures: Phase3FixtureStore = {
        ...fixturesStore,
        articles: fixturesStore.articles.map((a, idx) =>
          idx === fixtureIdx
            ? { ...a, content: result.nextHtml, updatedAt: new Date().toISOString() }
            : a
        ),
      };

      writeArchJsonAtomic(ARCH_FIXTURES_PATH, nextFixtures);
      writeArchJsonAtomic(ARCH_CHANGES_PATH, result.store);

      res.json({
        updatedChange: result.updated,
        ...buildPhase3Payload(store),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao aplicar alteração.',
      });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/changes/:id/revert',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const changeId = cleanText(req.params.id, 220);
    const notes = typeof req.body?.notes === 'string' ? cleanText(req.body.notes, 600) : undefined;
    if (!changeId) {
      res.status(400).json({ error: 'Identificador de alteração inválido.' });
      return;
    }

    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const { changesStore, fixturesStore } = readPhase3Stores();
      const targetChange = changesStore.changes.find((c) => c.id === changeId);
      if (!targetChange) {
        res.status(404).json({ error: 'Alteração editorial não encontrada.' });
        return;
      }

      const scope = resolveChangeTargetScope(targetChange);
      if (scope === 'published') {
        const policy = getActivePublishedWritePolicy();
        const gate = assertPublishedTargetAllowed({
          policy,
          articleId: targetChange.articleId,
          targetScope: 'published',
        });
        if (!gate.allowed) {
          res.status(gate.statusCode).json({ error: gate.reason });
          return;
        }
        const dualRev = revertPublishedLinkChangeDualFile({
          rootDir: process.cwd(),
          changeId,
          registry,
          notes,
          onAfterFilesChanged: invalidateStoreCache,
        });
        if (!dualRev.ok) {
          res.status(dualRev.statusCode).json({
            error: dualRev.reason,
            recovered: dualRev.recovered,
            ...buildPhase3Payload(loadStore()),
          });
          return;
        }
        res.json({
          updatedChange: dualRev.updated,
          restoredFileHashes: dualRev.restoredFileHashes,
          ...buildPhase3Payload(loadStore()),
        });
        return;
      }

      const fixtureIdx = fixturesStore.articles.findIndex((a) => a.id === targetChange.articleId);
      if (fixtureIdx === -1) {
        res.status(404).json({ error: 'Conteúdo fixture associado não encontrado.' });
        return;
      }

      const result = revertLinkChangeWithHashCheck({
        store: changesStore,
        changeId,
        currentArticleHtml: fixturesStore.articles[fixtureIdx].content,
        notes,
      });

      const validation = validateEditorialLinkChangesStore(result.store, registry);
      if (!validation.valid) {
        res.status(400).json({ error: 'Validação falhou.', details: validation.errors });
        return;
      }

      if (!result.ok) {
        if (result.store !== changesStore) {
          writeArchJsonAtomic(ARCH_CHANGES_PATH, result.store);
        }
        res.status(result.statusCode).json({
          error: result.reason,
          ...buildPhase3Payload(store),
        });
        return;
      }

      const nextFixtures: Phase3FixtureStore = {
        ...fixturesStore,
        articles: fixturesStore.articles.map((a, idx) =>
          idx === fixtureIdx
            ? { ...a, content: result.restoredHtml, updatedAt: new Date().toISOString() }
            : a
        ),
      };

      writeArchJsonAtomic(ARCH_FIXTURES_PATH, nextFixtures);
      writeArchJsonAtomic(ARCH_CHANGES_PATH, result.store);

      res.json({
        updatedChange: result.updated,
        ...buildPhase3Payload(store),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao reverter alteração.',
      });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/import-ai',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const linksStore = readArchJson<EditorialLinksStore>(ARCH_LINKS_PATH, {
        schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
        rules: DEFAULT_EDITORIAL_LINK_RULES,
        links: [],
        lastAuditAt: null,
        lastAuditSummary: null,
      });
      const analysesStore = readArchJson<EditorialAnalysesStore>(ARCH_ANALYSES_PATH, {
        schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
        analyses: [],
      });
      const { changesStore } = readPhase3Stores();

      const checked = validateAndPrepareAssistedAiImport({
        rawPayload: req.body,
        registry,
        existingLinks: linksStore.links,
      });

      if (!checked.valid || !checked.analysis || !checked.historyEvent) {
        res.status(400).json({
          error: 'O JSON de análise assistida por IA não passou na validação.',
          details: checked.errors,
        });
        return;
      }

      const nextAnalysesStore: EditorialAnalysesStore = {
        ...analysesStore,
        analyses: [checked.analysis, ...analysesStore.analyses],
      };
      const importedProposals = checked.proposals || [];
      const nextLinksStore: EditorialLinksStore = {
        ...linksStore,
        links: [...importedProposals, ...linksStore.links],
      };
      const nextChangesStore: EditorialLinkChangesStore = {
        ...changesStore,
        history: [checked.historyEvent, ...changesStore.history],
      };

      const vAnalyses = validateEditorialAnalysesStore(nextAnalysesStore, registry);
      const vLinks = validateEditorialLinksStore(nextLinksStore, registry);
      const vChanges = validateEditorialLinkChangesStore(nextChangesStore, registry);
      const allErrors = [...vAnalyses.errors, ...vLinks.errors, ...vChanges.errors];
      if (allErrors.length > 0) {
        res.status(400).json({
          error: 'Validação de integridade falhou antes da gravação.',
          details: allErrors,
        });
        return;
      }

      writeArchJsonAtomic(ARCH_ANALYSES_PATH, nextAnalysesStore);
      if (importedProposals.length > 0) {
        writeArchJsonAtomic(ARCH_LINKS_PATH, nextLinksStore);
      }
      writeArchJsonAtomic(ARCH_CHANGES_PATH, nextChangesStore);

      res.status(201).json({
        importedAnalysisId: checked.analysis.id,
        importedProposalsCount: importedProposals.length,
        changesPayload: buildPhase3Payload(store),
        architecturePayload: buildEditorialArchitecturePayload(store),
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? `Erro ao importar análise assistida: ${err.message}`
            : 'Erro ao importar análise assistida.',
      });
    }
  }
);

// ========================
// CONSOLIDATED EDITORIAL BATCHES (Phase 5 — Protected, Zero Auto-Apply)
// ========================
const ARCH_BATCHES_PATH = path.resolve(ARCH_DATA_DIR, 'editorial-batches.json');

function buildPhase5BatchesPayload(store: ReturnType<typeof loadStore>) {
  const { state: registry } = readVersionedEditorialRegistry(store);
  const batchesStore = readArchJson<EditorialBatchesStore>(ARCH_BATCHES_PATH, {
    schemaVersion: EDITORIAL_BATCHES_SCHEMA_VERSION,
    baselineHashes: {
      articlesTs: '',
      storeJson: '',
      editorialRegistryJson: '',
      editorialLinksJson: '',
      editorialLinkChangesJson: '',
    },
    appliedPilotReference: null,
    summary: {
      totalPendingProposals: 0,
      byPriority: { high: 0, good: 0, review: 0, discard: 0 },
      totalBatches: 0,
      recommendedBatchesCount: 0,
      preparedItemsCount: 0,
      approvedItemsCount: 0,
      rejectedItemsCount: 0,
      skippedDiscardCount: 0,
      appliedItemsCount: 0,
    },
    batches: [],
    history: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const validation = validateEditorialBatchesStore(batchesStore, registry);
  return {
    batchesStore,
    publishedPolicy: getActivePublishedWritePolicy(),
    validation,
    sourceFiles: {
      batches: 'data/editorial-batches.json',
      links: 'data/editorial-links.json',
      changes: 'data/editorial-link-changes.json',
      publishedSource: 'src/data/articles.ts',
      localStoreMirror: 'data/store.json',
    },
  };
}

app.get(
  '/api/admin/editorial-architecture/batches',
  requireAdmin,
  (_req: AuthedRequest, res: Response) => {
    try {
      const store = loadStore();
      res.json(buildPhase5BatchesPayload(store));
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? `Erro ao carregar lotes editoriais: ${err.message}`
            : 'Erro ao carregar lotes editoriais.',
      });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/batches/:id/decision',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const batchId = cleanText(req.params.id, 160);
    const rawDecision = cleanText(req.body?.decision, 30);
    const rawItemIds = Array.isArray(req.body?.itemIds) ? req.body.itemIds : [];
    const itemIds = rawItemIds
      .filter((id: unknown): id is string => typeof id === 'string')
      .map((id: string) => cleanText(id, 200))
      .filter(Boolean);
    const notes = typeof req.body?.notes === 'string' ? cleanText(req.body.notes, 600) : undefined;

    if (!batchId) {
      res.status(400).json({ error: 'Identificador de lote inválido.' });
      return;
    }
    if (
      rawDecision !== 'approved' &&
      rawDecision !== 'rejected' &&
      rawDecision !== 'pending_review'
    ) {
      res.status(400).json({
        error: 'Decisão inválida (use approved, rejected ou pending_review).',
      });
      return;
    }

    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const currentBatches = readArchJson<EditorialBatchesStore>(ARCH_BATCHES_PATH, null as unknown as EditorialBatchesStore);
      if (!currentBatches) {
        res.status(404).json({ error: 'Arquivo data/editorial-batches.json não encontrado.' });
        return;
      }

      const applied = applyBatchSelectionDecision({
        store: currentBatches,
        batchId,
        itemIds,
        decision: rawDecision,
        notes,
      });

      const validation = validateEditorialBatchesStore(applied.store, registry);
      if (!validation.valid) {
        res.status(400).json({
          error: 'Validação dos lotes falhou antes da gravação.',
          details: validation.errors,
        });
        return;
      }

      writeArchJsonAtomic(ARCH_BATCHES_PATH, applied.store);
      res.json({
        updatedItemsCount: applied.updatedItems.length,
        updatedBatchId: applied.updatedBatch.id,
        ...buildPhase5BatchesPayload(store),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar decisão no lote.';
      res.status(msg.includes('não encontrado') ? 404 : 400).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/editorial-architecture/batches/:id/apply',
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const batchId = cleanText(req.params.id, 160);
    if (!batchId) {
      res.status(400).json({ error: 'Identificador de lote inválido.' });
      return;
    }

    const writesEnabled =
      (process.env.ENABLE_PUBLISHED_ARTICLE_LINK_WRITES || '').trim().toLowerCase() === 'true';
    const batchWritesEnabled =
      (process.env.ALLOW_PUBLISHED_BATCH_WRITES || '').trim().toLowerCase() === 'true';

    if (!writesEnabled || !batchWritesEnabled) {
      res.status(403).json({
        error:
          'Execução real de lotes bloqueada por padrão. Requer autorização explícita com ENABLE_PUBLISHED_ARTICLE_LINK_WRITES=true e ALLOW_PUBLISHED_BATCH_WRITES=true.',
      });
      return;
    }

    try {
      const store = loadStore();
      const { state: registry } = readVersionedEditorialRegistry(store);
      const linksStore = readArchJson<EditorialLinksStore>(ARCH_LINKS_PATH, {
        schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
        rules: DEFAULT_EDITORIAL_LINK_RULES,
        links: [],
        lastAuditAt: null,
        lastAuditSummary: null,
      });

      const execRes = executeApprovedBatchSequentially({
        rootDir: process.cwd(),
        batchId,
        registry,
        rules: linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES,
        onAfterFilesChanged: invalidateStoreCache,
      });

      res.status(execRes.statusCode).json({
        ok: execRes.ok,
        haltedOnError: execRes.haltedOnError,
        appliedCount: execRes.appliedCount,
        results: execRes.results,
        ...(execRes.error ? { error: execRes.error } : {}),
        ...buildPhase5BatchesPayload(loadStore()),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Erro ao executar lote editorial.',
      });
    }
  }
);

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req: Request, res: Response, next) => {
      if (
        req.path.startsWith('/api/') ||
        req.path.startsWith('/uploads/') ||
        req.path.startsWith('/@') ||
        req.path.startsWith('/src/') ||
        req.path.startsWith('/node_modules/') ||
        /\.[a-zA-Z0-9]+$/.test(req.path)
      ) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const store = loadStore();
        const isHome = (req.path.replace(/\/+$/, '') || '/') === '/';
        const seo = resolveRouteSeo(
          req.path,
          store,
          isHome ? { homeFeaturedArticles: pickNextHomeArticles(store) } : undefined
        );
        const html = injectSeoIntoHtml(transformed, seo);
        res.status(seo.status).type('text/html').send(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const templatePath = path.resolve(distDir, 'index.html');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.includes('/assets/') ||
            normalized.includes('/src/assets/images/')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (normalized.endsWith('.html')) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Rota não encontrada.' });
        return;
      }
      const template = fs.readFileSync(templatePath, 'utf8');
      const store = loadStore();
      const isHome = (req.path.replace(/\/+$/, '') || '/') === '/';
      const seo = resolveRouteSeo(
        req.path,
        store,
        isHome ? { homeFeaturedArticles: pickNextHomeArticles(store) } : undefined
      );
      const html = injectSeoIntoHtml(template, seo);
      res
        .status(seo.status)
        .setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
        .type('text/html')
        .send(html);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
