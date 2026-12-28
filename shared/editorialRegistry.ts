import { isEligiblePublishedArticle } from './homeArticles.ts';
import { OFFICIAL_SITE_ORIGIN } from './sitemap.ts';
import type { Article, Book, Category, SiteSettings } from './types.ts';

export type EditorialContentType = 'page' | 'category' | 'article' | 'book';
export type EditorialContentStatus = 'draft' | 'published' | 'archived';
export type EditorialPageRole = 'main' | 'secondary' | 'legal';

export interface EditorialContent {
  id: string;
  type: EditorialContentType;
  pageRole?: EditorialPageRole;
  eligibleForInternalLinking?: boolean;
  title: string;
  slug: string;
  canonicalUrl: string;
  status: EditorialContentStatus;
  categoryId?: string;
  topics: string[];
  keywords: string[];
  publishedAt?: string;
  updatedAt?: string;
  createdAt: string;
  lastSyncedAt: string;
}

export interface EditorialSyncIssue {
  code:
    | 'duplicate_id'
    | 'duplicate_slug'
    | 'duplicate_url'
    | 'missing_from_source'
    | 'invalid_category'
    | 'missing_published_at'
    | 'missing_title'
    | 'missing_slug'
    | 'scheduled_mapped_as_draft';
  severity: 'warning' | 'error';
  contentId: string;
  type: EditorialContentType;
  message: string;
}

export interface EditorialSyncReport {
  syncedAt: string;
  found: number;
  foundByType: Record<EditorialContentType, number>;
  created: number;
  updated: number;
  unchanged: number;
  archivedMissing: number;
  duplicates: EditorialSyncIssue[];
  inconsistencies: EditorialSyncIssue[];
  missingIds: string[];
}

export const EDITORIAL_REGISTRY_SCHEMA_VERSION = 1;

export interface EditorialRegistryState {
  schemaVersion?: number;
  items: EditorialContent[];
  lastSyncedAt: string | null;
  lastSyncReport: EditorialSyncReport | null;
}

export interface EditorialRegistryValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  summary: EditorialRegistrySummary;
}

export interface EditorialRegistrySummary {
  total: number;
  totalPages: number;
  totalCategories: number;
  totalArticles: number;
  totalBooks: number;
  totalPublished: number;
  totalDraft: number;
  totalArchived: number;
  lastSyncedAt: string | null;
}

export interface EditorialRegistrySource {
  settings: Pick<SiteSettings, 'canonical_url'>;
  categories: Category[];
  articles: Article[];
  books: Book[];
}

interface RegisteredPageDefinition {
  id: string;
  title: string;
  slug: string;
  path: string;
  pageRole: EditorialPageRole;
  eligibleForInternalLinking: boolean;
  topics: string[];
  keywords: string[];
}

/**
 * Public static pages of the Glaucia Freitas project registered from real routes
 * in src/App.tsx and metadata in server/seo.ts.
 * Legal pages remain registered for inventory visibility with
 * eligibleForInternalLinking = false so future editorial link phases ignore them.
 */
export const MAIN_EDITORIAL_PAGES: readonly RegisteredPageDefinition[] = [
  {
    id: 'page-home',
    title: 'Início',
    slug: 'home',
    path: '/',
    pageRole: 'main',
    eligibleForInternalLinking: true,
    topics: [],
    keywords: [],
  },
  {
    id: 'page-livros',
    title: 'Livros',
    slug: 'livros',
    path: '/livros',
    pageRole: 'main',
    eligibleForInternalLinking: true,
    topics: ['Livros'],
    keywords: [],
  },
  {
    id: 'page-sobre',
    title: 'Sobre Glaucia Freitas',
    slug: 'sobre-glaucia-freitas',
    path: '/sobre-glaucia-freitas',
    pageRole: 'main',
    eligibleForInternalLinking: true,
    topics: ['Sobre a autora'],
    keywords: [],
  },
  {
    id: 'page-artigos',
    title: 'Artigos',
    slug: 'artigos',
    path: '/artigos',
    pageRole: 'main',
    eligibleForInternalLinking: true,
    topics: ['Artigos'],
    keywords: [],
  },
  {
    id: 'page-categorias',
    title: 'Categorias',
    slug: 'categorias',
    path: '/categorias',
    pageRole: 'secondary',
    eligibleForInternalLinking: true,
    topics: ['Categorias'],
    keywords: [],
  },
  {
    id: 'page-contato',
    title: 'Contato',
    slug: 'contato',
    path: '/contato',
    pageRole: 'secondary',
    eligibleForInternalLinking: true,
    topics: ['Contato'],
    keywords: [],
  },
  {
    id: 'page-politica-de-privacidade',
    title: 'Política de Privacidade',
    slug: 'politica-de-privacidade',
    path: '/politica-de-privacidade',
    pageRole: 'legal',
    eligibleForInternalLinking: false,
    topics: ['Legal'],
    keywords: [],
  },
  {
    id: 'page-termos-de-uso',
    title: 'Termos de Uso',
    slug: 'termos-de-uso',
    path: '/termos-de-uso',
    pageRole: 'legal',
    eligibleForInternalLinking: false,
    topics: ['Legal'],
    keywords: [],
  },
  {
    id: 'page-mapa-do-site',
    title: 'Mapa do Site',
    slug: 'mapa-do-site',
    path: '/mapa-do-site',
    pageRole: 'secondary',
    eligibleForInternalLinking: true,
    topics: ['Mapa do Site'],
    keywords: [],
  },
] as const;

export function normalizeCanonicalOrigin(raw?: string): string {
  const candidate = (raw || OFFICIAL_SITE_ORIGIN).trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(candidate)) {
    return candidate;
  }
  return OFFICIAL_SITE_ORIGIN;
}

export function normalizeComparableUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.origin.toLowerCase()}${cleanPath}`;
  } catch {
    const noQuery = trimmed.split('?')[0].split('#')[0];
    return noQuery.replace(/\/+$/, '') || '/';
  }
}

function normalizeStringArray(values: string[] | undefined): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function safeIsoOrUndefined(value?: string | null): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return undefined;
  return new Date(ms).toISOString();
}

function buildCanonicalUrl(origin: string, path: string): string {
  const normalizedPath = path === '/' ? '/' : path.startsWith('/') ? path : `/${path}`;
  return `${origin}${normalizedPath}`;
}

interface DiscoveredCandidate {
  id: string;
  type: EditorialContentType;
  pageRole?: EditorialPageRole;
  eligibleForInternalLinking?: boolean;
  title: string;
  slug: string;
  canonicalUrl: string;
  status: EditorialContentStatus;
  categoryId?: string;
  topics: string[];
  keywords: string[];
  publishedAt?: string;
  sourceUpdatedAt?: string;
  sourceCreatedAt?: string;
  issues: EditorialSyncIssue[];
}

function discoverFromSource(
  source: EditorialRegistrySource,
  nowMs: number
): DiscoveredCandidate[] {
  const origin = normalizeCanonicalOrigin(source.settings?.canonical_url);
  const candidates: DiscoveredCandidate[] = [];
  const categoryById = new Map<string, Category>();

  for (const cat of source.categories) {
    if (cat.id) categoryById.set(cat.id, cat);
  }

  // 1. Public pages (main, secondary, and legal)
  for (const page of MAIN_EDITORIAL_PAGES) {
    candidates.push({
      id: page.id,
      type: 'page',
      pageRole: page.pageRole,
      eligibleForInternalLinking: page.eligibleForInternalLinking,
      title: page.title,
      slug: page.slug,
      canonicalUrl: buildCanonicalUrl(origin, page.path),
      status: 'published',
      topics: normalizeStringArray(page.topics),
      keywords: normalizeStringArray(page.keywords),
      issues: [],
    });
  }

  // 2. Categories
  const sortedCategories = [...source.categories].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );
  for (const cat of sortedCategories) {
    const slug = (cat.slug || '').trim();
    const id = (cat.id || '').trim() || `cat-slug-${slug}`;
    const issues: EditorialSyncIssue[] = [];
    if (!cat.name?.trim()) {
      issues.push({
        code: 'missing_title',
        severity: 'error',
        contentId: id,
        type: 'category',
        message: `Categoria "${id}" está sem nome.`,
      });
    }
    if (!slug) {
      issues.push({
        code: 'missing_slug',
        severity: 'error',
        contentId: id,
        type: 'category',
        message: `Categoria "${cat.name || id}" está sem slug.`,
      });
    }
    candidates.push({
      id,
      type: 'category',
      title: (cat.name || '').trim(),
      slug,
      canonicalUrl: buildCanonicalUrl(origin, `/categorias/${encodeURIComponent(slug)}`),
      status: 'published',
      topics: cat.name?.trim() ? [cat.name.trim()] : [],
      keywords: [],
      issues,
    });
  }

  // 3. Books
  const sortedBooks = [...source.books].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );
  for (const book of sortedBooks) {
    const slug = (book.slug || '').trim();
    const id = (book.id || '').trim() || `book-slug-${slug}`;
    const issues: EditorialSyncIssue[] = [];
    if (!book.title?.trim()) {
      issues.push({
        code: 'missing_title',
        severity: 'error',
        contentId: id,
        type: 'book',
        message: `Livro "${id}" está sem título.`,
      });
    }
    if (!slug) {
      issues.push({
        code: 'missing_slug',
        severity: 'error',
        contentId: id,
        type: 'book',
        message: `Livro "${book.title || id}" está sem slug.`,
      });
    }
    const status: EditorialContentStatus = book.status === 'draft' ? 'draft' : 'published';
    const realTopics = normalizeStringArray([book.category, ...(book.themes || [])]);
    const realKeywords = normalizeStringArray(book.themes || []);
    const createdAt = safeIsoOrUndefined(book.created_at);
    const updatedAt = safeIsoOrUndefined(book.updated_at);

    candidates.push({
      id,
      type: 'book',
      title: (book.title || '').trim(),
      slug,
      canonicalUrl: buildCanonicalUrl(origin, `/livros/${encodeURIComponent(slug)}`),
      status,
      topics: realTopics,
      keywords: realKeywords,
      publishedAt: status === 'published' ? createdAt : undefined,
      sourceCreatedAt: createdAt,
      sourceUpdatedAt: updatedAt,
      issues,
    });
  }

  // 4. Articles
  const sortedArticles = [...source.articles].sort((a, b) => {
    const ta = Date.parse(a.published_at || a.created_at || '') || 0;
    const tb = Date.parse(b.published_at || b.created_at || '') || 0;
    return tb - ta;
  });
  for (const article of sortedArticles) {
    const slug = (article.slug || '').trim();
    const id = (article.id || '').trim() || `art-slug-${slug}`;
    const issues: EditorialSyncIssue[] = [];

    if (!article.title?.trim()) {
      issues.push({
        code: 'missing_title',
        severity: 'error',
        contentId: id,
        type: 'article',
        message: `Artigo "${id}" está sem título.`,
      });
    }
    if (!slug) {
      issues.push({
        code: 'missing_slug',
        severity: 'error',
        contentId: id,
        type: 'article',
        message: `Artigo "${article.title || id}" está sem slug.`,
      });
    }

    const category = article.category_id ? categoryById.get(article.category_id) : undefined;
    if (!category) {
      issues.push({
        code: 'invalid_category',
        severity: 'warning',
        contentId: id,
        type: 'article',
        message: `Artigo "${article.title || id}" referencia uma categoria inexistente (${article.category_id || 'vazia'}).`,
      });
    }

    let status: EditorialContentStatus = 'draft';
    if (article.status === 'published') {
      status = 'published';
    } else if (article.status === 'scheduled') {
      if (isEligiblePublishedArticle(article, nowMs)) {
        status = 'published';
      } else {
        status = 'draft';
        issues.push({
          code: 'scheduled_mapped_as_draft',
          severity: 'warning',
          contentId: id,
          type: 'article',
          message: `Artigo agendado "${article.title || id}" ainda não atingiu a data de publicação; registrado como rascunho até publicação.`,
        });
      }
    }

    const publishedAt = safeIsoOrUndefined(article.published_at);
    if (status === 'published' && !publishedAt) {
      issues.push({
        code: 'missing_published_at',
        severity: 'warning',
        contentId: id,
        type: 'article',
        message: `Artigo publicado "${article.title || id}" não possui data de publicação registrada.`,
      });
    }

    const realTopics = category?.name ? [category.name] : [];
    const realKeywords = normalizeStringArray(article.keywords || []);
    const createdAt = safeIsoOrUndefined(article.created_at);
    const updatedAt = safeIsoOrUndefined(article.updated_at);

    candidates.push({
      id,
      type: 'article',
      title: (article.title || '').trim(),
      slug,
      canonicalUrl: buildCanonicalUrl(origin, `/artigos/${encodeURIComponent(slug)}`),
      status,
      categoryId: category ? category.id : article.category_id || undefined,
      topics: realTopics,
      keywords: realKeywords,
      publishedAt,
      sourceCreatedAt: createdAt,
      sourceUpdatedAt: updatedAt,
      issues,
    });
  }

  return candidates;
}

function hasMetadataChanged(existing: EditorialContent, candidate: DiscoveredCandidate): boolean {
  if (existing.type !== candidate.type) return true;
  if ((existing.pageRole || undefined) !== (candidate.pageRole || undefined)) return true;
  if (
    (existing.eligibleForInternalLinking ?? undefined) !==
    (candidate.eligibleForInternalLinking ?? undefined)
  ) {
    return true;
  }
  if (existing.title !== candidate.title) return true;
  if (existing.slug !== candidate.slug) return true;
  if (existing.canonicalUrl !== candidate.canonicalUrl) return true;
  if (existing.status !== candidate.status) return true;
  if ((existing.categoryId || undefined) !== (candidate.categoryId || undefined)) return true;
  if (!arraysEqual(normalizeStringArray(existing.topics), candidate.topics)) return true;
  if (!arraysEqual(normalizeStringArray(existing.keywords), candidate.keywords)) return true;
  if ((existing.publishedAt || undefined) !== (candidate.publishedAt || undefined)) return true;
  if (
    candidate.sourceUpdatedAt &&
    (existing.updatedAt || undefined) !== candidate.sourceUpdatedAt
  ) {
    return true;
  }
  return false;
}

export function createEmptyRegistryState(): EditorialRegistryState {
  return {
    items: [],
    lastSyncedAt: null,
    lastSyncReport: null,
  };
}

export function synchronizeEditorialRegistry(params: {
  existing?: EditorialRegistryState | null;
  source: EditorialRegistrySource;
  nowIso?: string;
}): { state: EditorialRegistryState; report: EditorialSyncReport } {
  const nowIso = params.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();
  const existingItems = Array.isArray(params.existing?.items) ? params.existing!.items : [];
  const existingById = new Map<string, EditorialContent>();
  for (const item of existingItems) {
    if (item && item.id && !existingById.has(item.id)) {
      existingById.set(item.id, item);
    }
  }

  const candidates = discoverFromSource(params.source, nowMs);
  const duplicates: EditorialSyncIssue[] = [];
  const inconsistencies: EditorialSyncIssue[] = [];
  const foundByType: Record<EditorialContentType, number> = {
    page: 0,
    category: 0,
    article: 0,
    book: 0,
  };

  const seenIds = new Set<string>();
  const seenTypeSlugs = new Set<string>();
  const seenUrls = new Set<string>();
  const nextItems: EditorialContent[] = [];

  let created = 0;
  let updated = 0;
  let unchanged = 0;

  for (const candidate of candidates) {
    foundByType[candidate.type] += 1;
    for (const issue of candidate.issues) {
      inconsistencies.push(issue);
    }

    if (seenIds.has(candidate.id)) {
      const dup: EditorialSyncIssue = {
        code: 'duplicate_id',
        severity: 'error',
        contentId: candidate.id,
        type: candidate.type,
        message: `ID duplicado detectado na origem: "${candidate.id}" (${candidate.title || candidate.slug}). Registro duplicado ignorado.`,
      };
      duplicates.push(dup);
      inconsistencies.push(dup);
      continue;
    }
    seenIds.add(candidate.id);

    const typeSlugKey = `${candidate.type}:${candidate.slug.toLowerCase()}`;
    if (candidate.slug && seenTypeSlugs.has(typeSlugKey)) {
      const dup: EditorialSyncIssue = {
        code: 'duplicate_slug',
        severity: 'error',
        contentId: candidate.id,
        type: candidate.type,
        message: `Slug duplicado detectado em ${candidate.type}: "${candidate.slug}".`,
      };
      duplicates.push(dup);
      inconsistencies.push(dup);
    } else if (candidate.slug) {
      seenTypeSlugs.add(typeSlugKey);
    }

    const comparableUrl = normalizeComparableUrl(candidate.canonicalUrl);
    if (comparableUrl && seenUrls.has(comparableUrl)) {
      const dup: EditorialSyncIssue = {
        code: 'duplicate_url',
        severity: 'error',
        contentId: candidate.id,
        type: candidate.type,
        message: `URL canônica duplicada detectada: "${candidate.canonicalUrl}".`,
      };
      duplicates.push(dup);
      inconsistencies.push(dup);
    } else if (comparableUrl) {
      seenUrls.add(comparableUrl);
    }

    const prev = existingById.get(candidate.id);
    if (!prev) {
      created += 1;
      const entry: EditorialContent = {
        id: candidate.id,
        type: candidate.type,
        ...(candidate.pageRole ? { pageRole: candidate.pageRole } : {}),
        ...(typeof candidate.eligibleForInternalLinking === 'boolean'
          ? { eligibleForInternalLinking: candidate.eligibleForInternalLinking }
          : {}),
        title: candidate.title,
        slug: candidate.slug,
        canonicalUrl: candidate.canonicalUrl,
        status: candidate.status,
        ...(candidate.categoryId ? { categoryId: candidate.categoryId } : {}),
        topics: candidate.topics,
        keywords: candidate.keywords,
        ...(candidate.publishedAt ? { publishedAt: candidate.publishedAt } : {}),
        ...(candidate.sourceUpdatedAt ? { updatedAt: candidate.sourceUpdatedAt } : {}),
        createdAt: candidate.sourceCreatedAt || nowIso,
        lastSyncedAt: nowIso,
      };
      nextItems.push(entry);
    } else if (hasMetadataChanged(prev, candidate)) {
      updated += 1;
      const entry: EditorialContent = {
        id: prev.id, // Always preserve stable ID
        type: candidate.type,
        ...(candidate.pageRole ? { pageRole: candidate.pageRole } : {}),
        ...(typeof candidate.eligibleForInternalLinking === 'boolean'
          ? { eligibleForInternalLinking: candidate.eligibleForInternalLinking }
          : {}),
        title: candidate.title,
        slug: candidate.slug,
        canonicalUrl: candidate.canonicalUrl,
        status: candidate.status,
        ...(candidate.categoryId ? { categoryId: candidate.categoryId } : {}),
        topics: candidate.topics,
        keywords: candidate.keywords,
        ...(candidate.publishedAt ? { publishedAt: candidate.publishedAt } : {}),
        updatedAt: candidate.sourceUpdatedAt || nowIso,
        createdAt: prev.createdAt || candidate.sourceCreatedAt || nowIso,
        lastSyncedAt: nowIso,
      };
      nextItems.push(entry);
    } else {
      unchanged += 1;
      nextItems.push({
        ...prev,
        lastSyncedAt: nowIso,
      });
    }
  }

  // Flag contents that were previously registered but are no longer found in the source.
  // Never auto-delete to avoid accidental data loss on temporary omissions.
  const missingIds: string[] = [];
  let archivedMissing = 0;

  for (const prev of existingItems) {
    if (!prev || !prev.id || seenIds.has(prev.id)) continue;
    missingIds.push(prev.id);
    const wasAlreadyArchived = prev.status === 'archived';
    if (!wasAlreadyArchived) {
      archivedMissing += 1;
      updated += 1;
    } else {
      unchanged += 1;
    }
    const issue: EditorialSyncIssue = {
      code: 'missing_from_source',
      severity: 'warning',
      contentId: prev.id,
      type: prev.type,
      message: `Conteúdo "${prev.title || prev.id}" (${prev.canonicalUrl}) não foi encontrado na origem; mantido como arquivado sem exclusão automática.`,
    };
    inconsistencies.push(issue);
    nextItems.push({
      ...prev,
      status: 'archived',
      updatedAt: wasAlreadyArchived ? prev.updatedAt : nowIso,
      lastSyncedAt: nowIso,
    });
  }

  const typeOrder: Record<EditorialContentType, number> = {
    page: 1,
    category: 2,
    book: 3,
    article: 4,
  };

  nextItems.sort((a, b) => {
    const typeDiff = typeOrder[a.type] - typeOrder[b.type];
    if (typeDiff !== 0) return typeDiff;
    if (a.type === 'article' && b.type === 'article') {
      const ta = Date.parse(a.publishedAt || a.createdAt || '') || 0;
      const tb = Date.parse(b.publishedAt || b.createdAt || '') || 0;
      return tb - ta;
    }
    return a.title.localeCompare(b.title, 'pt-BR');
  });

  const report: EditorialSyncReport = {
    syncedAt: nowIso,
    found: candidates.length,
    foundByType,
    created,
    updated,
    unchanged,
    archivedMissing,
    duplicates,
    inconsistencies,
    missingIds,
  };

  return {
    state: {
      schemaVersion: EDITORIAL_REGISTRY_SCHEMA_VERSION,
      items: nextItems,
      lastSyncedAt: nowIso,
      lastSyncReport: report,
    },
    report,
  };
}

export function computeEditorialRegistrySummary(
  state: EditorialRegistryState
): EditorialRegistrySummary {
  const items = state.items || [];
  let totalPages = 0;
  let totalCategories = 0;
  let totalArticles = 0;
  let totalBooks = 0;
  let totalPublished = 0;
  let totalDraft = 0;
  let totalArchived = 0;

  for (const item of items) {
    if (item.type === 'page') totalPages += 1;
    else if (item.type === 'category') totalCategories += 1;
    else if (item.type === 'article') totalArticles += 1;
    else if (item.type === 'book') totalBooks += 1;

    if (item.status === 'published') totalPublished += 1;
    else if (item.status === 'draft') totalDraft += 1;
    else if (item.status === 'archived') totalArchived += 1;
  }

  return {
    total: items.length,
    totalPages,
    totalCategories,
    totalArticles,
    totalBooks,
    totalPublished,
    totalDraft,
    totalArchived,
    lastSyncedAt: state.lastSyncedAt,
  };
}

export interface EditorialRegistryFilter {
  type?: string;
  categoryId?: string;
  status?: string;
  search?: string;
}

export function filterEditorialRegistryItems(
  items: EditorialContent[],
  filter: EditorialRegistryFilter
): EditorialContent[] {
  const type = (filter.type || '').trim();
  const categoryId = (filter.categoryId || '').trim();
  const status = (filter.status || '').trim();
  const search = (filter.search || '').trim().toLowerCase();

  return items.filter((item) => {
    if (type && ['page', 'category', 'article', 'book'].includes(type) && item.type !== type) {
      return false;
    }
    if (categoryId) {
      const matchesArticleCategory = item.categoryId === categoryId;
      const matchesCategoryEntity = item.type === 'category' && item.id === categoryId;
      if (!matchesArticleCategory && !matchesCategoryEntity) {
        return false;
      }
    }
    if (status && ['draft', 'published', 'archived'].includes(status) && item.status !== status) {
      return false;
    }
    if (search) {
      const inTitle = item.title.toLowerCase().includes(search);
      const inSlug = item.slug.toLowerCase().includes(search);
      const inUrl = item.canonicalUrl.toLowerCase().includes(search);
      if (!inTitle && !inSlug && !inUrl) {
        return false;
      }
    }
    return true;
  });
}

const VALID_TYPES: readonly EditorialContentType[] = ['page', 'category', 'article', 'book'];
const VALID_STATUSES: readonly EditorialContentStatus[] = ['draft', 'published', 'archived'];
const VALID_PAGE_ROLES: readonly EditorialPageRole[] = ['main', 'secondary', 'legal'];

export function validateEditorialRegistry(
  state: unknown,
  source: EditorialRegistrySource
): EditorialRegistryValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const emptySummary: EditorialRegistrySummary = {
    total: 0,
    totalPages: 0,
    totalCategories: 0,
    totalArticles: 0,
    totalBooks: 0,
    totalPublished: 0,
    totalDraft: 0,
    totalArchived: 0,
    lastSyncedAt: null,
  };

  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return {
      valid: false,
      errors: ['Estrutura raiz do Registro Editorial inválida (esperado objeto JSON).'],
      warnings,
      summary: emptySummary,
    };
  }

  const candidateState = state as Partial<EditorialRegistryState>;
  if (candidateState.schemaVersion !== EDITORIAL_REGISTRY_SCHEMA_VERSION) {
    errors.push(
      `Versão do esquema inválida ou ausente (recebido: ${String(candidateState.schemaVersion)}, esperado: ${EDITORIAL_REGISTRY_SCHEMA_VERSION}).`
    );
  }

  if (!Array.isArray(candidateState.items)) {
    return {
      valid: false,
      errors: [...errors, 'Campo "items" ausente ou inválido (esperado array).'],
      warnings,
      summary: emptySummary,
    };
  }

  const sourceCategoryIds = new Set(source.categories.map((c) => c.id));
  const registryCategoryIds = new Set<string>();
  for (const item of candidateState.items) {
    if (item && typeof item === 'object' && item.type === 'category' && item.id) {
      registryCategoryIds.add(item.id);
    }
  }

  const seenIds = new Set<string>();
  const seenTypeSlugs = new Set<string>();
  const seenUrls = new Set<string>();

  for (let i = 0; i < candidateState.items.length; i += 1) {
    const raw = candidateState.items[i] as Partial<EditorialContent>;
    const label = raw?.id ? `"${raw.id}"` : `índice ${i}`;

    if (!raw || typeof raw !== 'object') {
      errors.push(`Registro no ${label} não é um objeto válido.`);
      continue;
    }

    if (typeof raw.id !== 'string' || !raw.id.trim()) {
      errors.push(`Registro no índice ${i} possui "id" ausente ou inválido.`);
    } else if (seenIds.has(raw.id)) {
      errors.push(`ID duplicado detectado: "${raw.id}".`);
    } else {
      seenIds.add(raw.id);
    }

    if (!raw.type || !VALID_TYPES.includes(raw.type)) {
      errors.push(`Registro ${label} possui tipo inválido: "${String(raw.type)}".`);
    }

    if (!raw.status || !VALID_STATUSES.includes(raw.status)) {
      errors.push(`Registro ${label} possui estado inválido: "${String(raw.status)}".`);
    }

    if (typeof raw.title !== 'string' || !raw.title.trim()) {
      errors.push(`Registro ${label} possui "title" ausente ou vazio.`);
    }

    if (typeof raw.slug !== 'string' || !raw.slug.trim()) {
      errors.push(`Registro ${label} possui "slug" ausente ou vazio.`);
    } else if (raw.type && VALID_TYPES.includes(raw.type)) {
      const typeSlugKey = `${raw.type}:${raw.slug.trim().toLowerCase()}`;
      if (seenTypeSlugs.has(typeSlugKey)) {
        errors.push(`Combinação type + slug duplicada: "${typeSlugKey}" (${label}).`);
      } else {
        seenTypeSlugs.add(typeSlugKey);
      }
    }

    if (typeof raw.canonicalUrl !== 'string' || !raw.canonicalUrl.trim()) {
      errors.push(`Registro ${label} possui "canonicalUrl" ausente ou vazio.`);
    } else {
      const normalizedUrl = normalizeComparableUrl(raw.canonicalUrl);
      if (seenUrls.has(normalizedUrl)) {
        errors.push(`URL canônica duplicada: "${raw.canonicalUrl}" (${label}).`);
      } else {
        seenUrls.add(normalizedUrl);
      }
      if (!/^https?:\/\//i.test(raw.canonicalUrl)) {
        errors.push(`URL canônica inválida em ${label}: "${raw.canonicalUrl}".`);
      }
    }

    if (!Array.isArray(raw.topics)) {
      errors.push(`Registro ${label} possui "topics" inválido (esperado array).`);
    }
    if (!Array.isArray(raw.keywords)) {
      errors.push(`Registro ${label} possui "keywords" inválido (esperado array).`);
    }

    if (typeof raw.createdAt !== 'string' || Number.isNaN(Date.parse(raw.createdAt))) {
      errors.push(`Registro ${label} possui "createdAt" ausente ou inválido.`);
    }
    if (typeof raw.lastSyncedAt !== 'string' || Number.isNaN(Date.parse(raw.lastSyncedAt))) {
      errors.push(`Registro ${label} possui "lastSyncedAt" ausente ou inválido.`);
    }
    if (raw.publishedAt !== undefined && Number.isNaN(Date.parse(raw.publishedAt))) {
      errors.push(`Registro ${label} possui "publishedAt" inválido.`);
    }
    if (raw.updatedAt !== undefined && Number.isNaN(Date.parse(raw.updatedAt))) {
      errors.push(`Registro ${label} possui "updatedAt" inválido.`);
    }

    if (raw.type === 'page') {
      if (raw.pageRole !== undefined && !VALID_PAGE_ROLES.includes(raw.pageRole)) {
        errors.push(`Página ${label} possui "pageRole" inválido: "${String(raw.pageRole)}".`);
      }
      if (
        raw.eligibleForInternalLinking !== undefined &&
        typeof raw.eligibleForInternalLinking !== 'boolean'
      ) {
        errors.push(`Página ${label} possui "eligibleForInternalLinking" inválido (esperado boolean).`);
      }
      if (raw.pageRole === 'legal' && raw.eligibleForInternalLinking === true) {
        errors.push(
          `Página legal ${label} não deve estar marcada como elegível para linkagem editorial interna.`
        );
      }
    }

    if (raw.type === 'article' && raw.status !== 'archived') {
      if (!raw.categoryId || !sourceCategoryIds.has(raw.categoryId)) {
        errors.push(
          `Artigo ${label} referencia categoria inexistente na origem: "${String(raw.categoryId || '')}".`
        );
      } else if (!registryCategoryIds.has(raw.categoryId)) {
        errors.push(
          `Artigo ${label} referencia categoria ausente no Registro Editorial: "${raw.categoryId}".`
        );
      }
    }
  }

  // Verify full coverage against real project sources (pages, categories, books, articles)
  const expectedSourceIds: Array<{ type: EditorialContentType; id: string }> = [
    ...MAIN_EDITORIAL_PAGES.map((p) => ({ type: 'page' as const, id: p.id })),
    ...source.categories.map((c) => ({ type: 'category' as const, id: c.id })),
    ...source.books.map((b) => ({ type: 'book' as const, id: b.id })),
    ...source.articles.map((a) => ({ type: 'article' as const, id: a.id })),
  ];

  for (const expected of expectedSourceIds) {
    if (!seenIds.has(expected.id)) {
      errors.push(
        `Conteúdo real da origem (${expected.type}: "${expected.id}") não está registrado em data/editorial-registry.json.`
      );
    }
  }

  // Warn about archived entries no longer present in the source
  const activeSourceIdSet = new Set(expectedSourceIds.map((e) => e.id));
  for (const item of candidateState.items) {
    if (item && item.id && !activeSourceIdSet.has(item.id)) {
      warnings.push(
        `Registro "${item.id}" (${item.status}) não existe mais nas fontes atuais; mantido sem exclusão automática.`
      );
    }
  }

  const summary = computeEditorialRegistrySummary({
    schemaVersion: candidateState.schemaVersion,
    items: candidateState.items,
    lastSyncedAt: candidateState.lastSyncedAt ?? null,
    lastSyncReport: candidateState.lastSyncReport ?? null,
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    summary,
  };
}
