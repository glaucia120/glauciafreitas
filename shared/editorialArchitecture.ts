import type {
  EditorialContent,
  EditorialRegistryState,
} from './editorialRegistry.ts';
import { normalizeComparableUrl } from './editorialRegistry.ts';
import { isEligiblePublishedArticle } from './homeArticles.ts';
import type { Article, Book, Category } from './types.ts';

export const EDITORIAL_ARCHITECTURE_SCHEMA_VERSION = 1;

export type EditorialLinkType =
  | 'article_to_article'
  | 'article_to_category'
  | 'article_to_book'
  | 'category_to_category'
  | 'category_to_article'
  | 'book_to_article'
  | 'book_to_category';

export type EditorialLinkStatus =
  | 'proposed'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'deferred'
  | 'implemented';

export type EditorialAnalysisSource = 'local_rules' | 'assisted_ai' | 'human_review';

export type RelevanceBand = 'very_high' | 'high' | 'medium' | 'low';

export interface RelevanceWeights {
  thematicRelation: number; // 30
  contentComplementarity: number; // 25
  readingIntent: number; // 20
  editorialCoherence: number; // 15
  architectureBalance: number; // 10
}

export interface EditorialLinkRules {
  maxContextualArticleLinks: number;
  recommendedMinArticleLinks: number;
  maxContextualCategoryLinks: number;
  maxContextualBookLinks: number;
  maxRelatedCards: number;
  maxComplementaryCategories: number;
  weights: RelevanceWeights;
}

export const DEFAULT_EDITORIAL_LINK_RULES: EditorialLinkRules = {
  maxContextualArticleLinks: 4,
  recommendedMinArticleLinks: 1,
  maxContextualCategoryLinks: 2,
  maxContextualBookLinks: 1,
  maxRelatedCards: 3,
  maxComplementaryCategories: 2,
  weights: {
    thematicRelation: 30,
    contentComplementarity: 25,
    readingIntent: 20,
    editorialCoherence: 15,
    architectureBalance: 10,
  },
};

export interface ScoreBreakdown {
  thematicRelation: number;
  contentComplementarity: number;
  readingIntent: number;
  editorialCoherence: number;
  architectureBalance: number;
}

export interface EditorialLink {
  id: string;
  sourceId: string;
  targetId: string;
  type: EditorialLinkType;
  anchorText: string;
  location: string;
  justification: string;
  relevanceScore: number | null;
  scoreBreakdown?: ScoreBreakdown;
  analysisSource: EditorialAnalysisSource;
  status: EditorialLinkStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  implementedAt?: string;
  rejectedAt?: string;
}

export type AuditSeverity = 'error' | 'warning' | 'opportunity';

export interface LinkAuditIssue {
  code:
    | 'duplicate_link'
    | 'broken_link'
    | 'invalid_target'
    | 'non_eligible_target'
    | 'over_limit_article_links'
    | 'over_limit_category_links'
    | 'over_limit_book_links'
    | 'over_limit_related_cards'
    | 'related_includes_self'
    | 'related_duplicate'
    | 'missing_incoming_links'
    | 'missing_outgoing_links'
    | 'isolated_article'
    | 'inconsistent_url'
    | 'pending_proposal';
  severity: AuditSeverity;
  contentId?: string;
  linkId?: string;
  message: string;
}

export interface ExtractedHtmlLink {
  href: string;
  anchorText: string;
  isInternal: boolean;
  normalizedPath: string;
}

export interface ArticleAuditRow {
  articleId: string;
  title: string;
  slug: string;
  categoryId: string;
  status: string;
  outgoingArticleLinks: string[];
  incomingArticleLinks: string[];
  categoryLinks: string[];
  bookLinks: string[];
  relatedCards: string[];
  duplicateLinks: string[];
  brokenLinks: string[];
  invalidTargets: string[];
  overLimit: boolean;
  underReview: number;
  missingIncomingLinks: boolean;
  missingOutgoingLinks: boolean;
  isolated: boolean;
}

export interface LinkAuditReport {
  auditedAt: string;
  outgoingArticleLinks: number;
  incomingArticleLinks: number;
  categoryLinks: number;
  bookLinks: number;
  relatedCards: number;
  duplicateLinks: string[];
  brokenLinks: string[];
  invalidTargets: string[];
  overLimit: string[];
  underReview: string[];
  missingIncomingLinks: string[];
  missingOutgoingLinks: string[];
  isolatedArticles: string[];
  articleRows: ArticleAuditRow[];
  auditIssues: LinkAuditIssue[];
  countsBySeverity: Record<AuditSeverity, number>;
}

export interface EditorialAnalysis {
  id: string;
  analysisType: 'pre_article' | 'post_publish_inbound' | 'cluster_gap' | 'assisted_ai_export';
  contentId: string;
  relatedContentIds: string[];
  summary: string;
  recommendations: string[];
  analysisSource: EditorialAnalysisSource;
  createdAt: string;
  updatedAt: string;
}

export type EditorialHistoryAction =
  | 'proposal_created'
  | 'proposal_approved'
  | 'proposal_rejected'
  | 'proposal_deferred'
  | 'proposal_implemented'
  | 'relation_removed'
  | 'audit_executed'
  | 'rules_updated';

export interface EditorialHistoryEvent {
  id: string;
  action: EditorialHistoryAction;
  linkId?: string;
  contentId?: string;
  previousStatus?: EditorialLinkStatus;
  nextStatus?: EditorialLinkStatus;
  note: string;
  actor: 'local_script' | 'human_admin';
  createdAt: string;
}

export interface EditorialLinksStore {
  schemaVersion: number;
  rules: EditorialLinkRules;
  links: EditorialLink[];
  lastAuditAt: string | null;
  lastAuditSummary: {
    errors: number;
    warnings: number;
    opportunities: number;
    isolatedArticles: number;
    missingIncomingLinks: number;
    missingOutgoingLinks: number;
    implementedLinks: number;
    pendingProposals: number;
  } | null;
}

export interface EditorialAnalysesStore {
  schemaVersion: number;
  analyses: EditorialAnalysis[];
}

export interface EditorialHistoryStore {
  schemaVersion: number;
  events: EditorialHistoryEvent[];
}

export interface EditorialArchitectureValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface PreArticleReportInput {
  title: string;
  topic: string;
  categoryId: string;
  keywords: string[];
}

export interface PreArticleReportResult {
  generatedAt: string;
  analysisSource: 'local_rules';
  disclaimer: string;
  input: PreArticleReportInput;
  similarArticles: Array<{
    id: string;
    title: string;
    slug: string;
    categoryId: string;
    sharedKeywords: string[];
    overlapLevel: 'alta' | 'media' | 'baixa';
  }>;
  cannibalizationRisk: 'alto' | 'medio' | 'baixo';
  cannibalizationReason: string;
  complementaryContents: Array<{
    id: string;
    title: string;
    type: string;
    reason: string;
  }>;
  relatedCategories: Array<{ id: string; name: string; reason: string }>;
  relatedBooks: Array<{ id: string; title: string; reason: string }>;
  outboundOpportunities: Array<{ targetId: string; title: string; type: string; justification: string }>;
  inboundOpportunities: Array<{ sourceId: string; title: string; justification: string }>;
  editorialGaps: string[];
}

const VALID_LINK_TYPES: readonly EditorialLinkType[] = [
  'article_to_article',
  'article_to_category',
  'article_to_book',
  'category_to_category',
  'category_to_article',
  'book_to_article',
  'book_to_category',
];

const VALID_LINK_STATUSES: readonly EditorialLinkStatus[] = [
  'proposed',
  'pending_review',
  'approved',
  'rejected',
  'deferred',
  'implemented',
];

const VALID_ANALYSIS_SOURCES: readonly EditorialAnalysisSource[] = [
  'local_rules',
  'assisted_ai',
  'human_review',
];

const VALID_HISTORY_ACTIONS: readonly EditorialHistoryAction[] = [
  'proposal_created',
  'proposal_approved',
  'proposal_rejected',
  'proposal_deferred',
  'proposal_implemented',
  'relation_removed',
  'audit_executed',
  'rules_updated',
];

export const OFFICIAL_SITE_ORIGINS = [
  'https://glauciafreitas.vercel.app',
  'http://localhost:3000',
];

export function classifyRelevanceScore(score: number): {
  band: RelevanceBand;
  label: string;
} {
  if (score >= 85) return { band: 'very_high', label: 'Relação muito alta' };
  if (score >= 70) return { band: 'high', label: 'Relação alta' };
  if (score >= 50) return { band: 'medium', label: 'Relação média' };
  return { band: 'low', label: 'Relação baixa' };
}

function normalizeToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokenizeList(values: string[] | undefined): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const clean = normalizeToken(String(v || ''));
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function computeSharedKeywords(a: string[], b: string[]): string[] {
  const normA = new Map<string, string>();
  for (const item of a) {
    const key = normalizeToken(item);
    if (key && !normA.has(key)) normA.set(key, item.trim());
  }
  const shared: string[] = [];
  const added = new Set<string>();
  for (const item of b) {
    const key = normalizeToken(item);
    if (key && normA.has(key) && !added.has(key)) {
      added.add(key);
      shared.push(normA.get(key)!);
    }
  }
  return shared;
}

function computeWordOverlap(textA: string, textB: string): number {
  const stopWords = new Set([
    'para', 'como', 'mais', 'sobre', 'seus', 'suas', 'vida', 'voce', 'pode', 'que',
    'com', 'sem', 'uma', 'uns', 'umas', 'dos', 'das', 'por', 'nos', 'nas', 'seu',
    'sua', 'pela', 'pelo', 'quando', 'entre', 'cada', 'isso', 'essa', 'esse',
  ]);
  const toSet = (raw: string) =>
    new Set(
      normalizeToken(raw)
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stopWords.has(w))
    );
  const sA = toSet(textA);
  const sB = toSet(textB);
  if (sA.size === 0 || sB.size === 0) return 0;
  let hits = 0;
  for (const w of sA) {
    if (sB.has(w)) hits += 1;
  }
  return hits;
}

export function extractHtmlLinks(html: string): ExtractedHtmlLink[] {
  if (!html) return [];
  const results: ExtractedHtmlLink[] = [];
  const regex = /<a\s+[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const href = (match[1] ?? match[2] ?? '').trim();
    const anchorText = stripTags(match[3] || '');
    if (!href) continue;

    let isInternal = false;
    let normalizedPath = href;

    if (href.startsWith('/') && !href.startsWith('//')) {
      isInternal = true;
      normalizedPath = href.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
    } else if (/^https?:\/\//i.test(href)) {
      try {
        const parsed = new URL(href);
        if (
          parsed.hostname.toLowerCase() === 'glauciafreitas.vercel.app' ||
          parsed.hostname.toLowerCase() === 'localhost'
        ) {
          isInternal = true;
          normalizedPath = parsed.pathname.replace(/\/+$/, '') || '/';
        }
      } catch {
        // Keep external/invalid href as-is for broken link detection
      }
    }

    results.push({ href, anchorText, isInternal, normalizedPath });
  }
  return results;
}

function getRelatedArticlesForAudit(
  article: Article,
  allArticles: Article[],
  maxCards: number,
  nowMs: number
): string[] {
  return allArticles
    .filter((a) => a.id !== article.id && isEligiblePublishedArticle(a, nowMs))
    .sort((a, b) => {
      const sameA = a.category_id === article.category_id ? 1 : 0;
      const sameB = b.category_id === article.category_id ? 1 : 0;
      if (sameA !== sameB) return sameB - sameA;
      const ta = Date.parse(a.published_at || a.created_at || '') || 0;
      const tb = Date.parse(b.published_at || b.created_at || '') || 0;
      return tb - ta;
    })
    .slice(0, maxCards)
    .map((a) => a.id);
}

function buildStableLinkId(sourceId: string, targetId: string, type: EditorialLinkType): string {
  const prefixMap: Record<EditorialLinkType, string> = {
    article_to_article: 'aa',
    article_to_category: 'ac',
    article_to_book: 'ab',
    category_to_category: 'cc',
    category_to_article: 'ca',
    book_to_article: 'ba',
    book_to_category: 'bc',
  };
  return `lnk-${prefixMap[type]}-${sourceId}__${targetId}`;
}

export function extractImplementedLinksFromArticles(params: {
  articles: Article[];
  categories: Category[];
  books: Book[];
  registry: EditorialRegistryState;
  nowIso: string;
}): EditorialLink[] {
  const { articles, categories, books, registry, nowIso } = params;
  const articleBySlug = new Map(articles.map((a) => [a.slug, a]));
  const catBySlug = new Map(categories.map((c) => [c.slug, c]));
  const bookBySlug = new Map(books.map((b) => [b.slug, b]));
  const registryById = new Map(registry.items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const extracted: EditorialLink[] = [];

  for (const art of articles) {
    const htmlLinks = extractHtmlLinks(art.content || '');
    for (const h of htmlLinks) {
      if (!h.isInternal) continue;
      let targetId: string | null = null;
      let type: EditorialLinkType | null = null;

      if (h.normalizedPath.startsWith('/artigos/')) {
        const slug = decodeURIComponent(h.normalizedPath.slice('/artigos/'.length));
        const target = articleBySlug.get(slug);
        if (target && target.id !== art.id) {
          targetId = target.id;
          type = 'article_to_article';
        }
      } else if (h.normalizedPath.startsWith('/categorias/')) {
        const slug = decodeURIComponent(h.normalizedPath.slice('/categorias/'.length));
        const target = catBySlug.get(slug);
        if (target) {
          targetId = target.id;
          type = 'article_to_category';
        }
      } else if (h.normalizedPath.startsWith('/livros/')) {
        const slug = decodeURIComponent(h.normalizedPath.slice('/livros/'.length));
        const target = bookBySlug.get(slug);
        if (target) {
          targetId = target.id;
          type = 'article_to_book';
        }
      }

      if (!targetId || !type || !registryById.has(targetId)) continue;
      const key = `${art.id}|${targetId}|${type}`;
      if (seen.has(key)) continue;
      seen.add(key);

      extracted.push({
        id: buildStableLinkId(art.id, targetId, type),
        sourceId: art.id,
        targetId,
        type,
        anchorText: h.anchorText,
        location: 'Corpo do artigo',
        justification: 'Link contextual já publicado no corpo do artigo (extraído das fontes reais).',
        relevanceScore: null,
        analysisSource: 'human_review',
        status: 'implemented',
        notes: 'Detectado automaticamente durante auditoria local.',
        createdAt: art.published_at || art.created_at || nowIso,
        updatedAt: nowIso,
        approvedAt: art.published_at || art.created_at || nowIso,
        implementedAt: art.published_at || art.created_at || nowIso,
      });
    }
  }

  return extracted;
}

/**
 * Generates deterministic local-rule proposals ONLY when there is concrete
 * factual overlap (shared category, shared keywords, or book theme match).
 * NEVER claims semantic AI scoring — explicitly marks analysisSource: 'local_rules'.
 */
export function generateDeterministicLinkProposals(params: {
  articles: Article[];
  categories: Category[];
  books: Book[];
  registry: EditorialRegistryState;
  existingLinks: EditorialLink[];
  rules: EditorialLinkRules;
  nowIso: string;
}): EditorialLink[] {
  const { articles, categories, books, registry, existingLinks, nowIso } = params;
  const eligibleIds = new Set(
    registry.items
      .filter(
        (i) =>
          i.status === 'published' &&
          !(i.type === 'page' && i.eligibleForInternalLinking === false)
      )
      .map((i) => i.id)
  );
  const existingPairKeys = new Set(
    existingLinks.map((l) => `${l.sourceId}|${l.targetId}|${l.type}`)
  );
  const incomingCount = new Map<string, number>();
  for (const l of existingLinks) {
    if (l.type === 'article_to_article' && l.status === 'implemented') {
      incomingCount.set(l.targetId, (incomingCount.get(l.targetId) || 0) + 1);
    }
  }

  const proposals: EditorialLink[] = [];
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  // 1. Article -> Article proposals (shared category OR >= 2 shared keywords / strong title overlap)
  for (const source of articles) {
    if (!eligibleIds.has(source.id)) continue;
    for (const target of articles) {
      if (source.id === target.id || !eligibleIds.has(target.id)) continue;
      const key = `${source.id}|${target.id}|article_to_article`;
      if (existingPairKeys.has(key)) continue;

      const sameCategory = source.category_id === target.category_id;
      const sharedKeywords = computeSharedKeywords(source.keywords, target.keywords);
      const titleWordOverlap = computeWordOverlap(
        `${source.title} ${source.excerpt}`,
        `${target.title} ${target.excerpt}`
      );

      // Strict filter: avoid artificial relations!
      if (!sameCategory && sharedKeywords.length < 1 && titleWordOverlap < 3) {
        continue;
      }

      const targetHasNoIncoming = (incomingCount.get(target.id) || 0) === 0;
      const thematicRelation = Math.min(
        30,
        (sameCategory ? 18 : 6) + Math.min(12, sharedKeywords.length * 4)
      );
      const contentComplementarity = Math.min(
        25,
        (sameCategory ? 14 : 10) + Math.min(11, titleWordOverlap * 3)
      );
      const readingIntent = sameCategory ? 15 : 11;
      const editorialCoherence = sharedKeywords.length > 0 ? 12 : 9;
      const architectureBalance = targetHasNoIncoming ? 10 : 5;
      const relevanceScore =
        thematicRelation +
        contentComplementarity +
        readingIntent +
        editorialCoherence +
        architectureBalance;

      // Skip low-relevance heuristic pairs (< 50)
      if (relevanceScore < 50) continue;

      const reasons: string[] = [];
      if (sameCategory) {
        reasons.push(
          `Mesma categoria (${categoryNameById.get(source.category_id) || source.category_id}).`
        );
      }
      if (sharedKeywords.length > 0) {
        reasons.push(`Palavras-chave em comum: ${sharedKeywords.slice(0, 4).join(', ')}.`);
      }
      if (targetHasNoIncoming) {
        reasons.push('O artigo de destino ainda não possui links contextuais de entrada.');
      }

      proposals.push({
        id: buildStableLinkId(source.id, target.id, 'article_to_article'),
        sourceId: source.id,
        targetId: target.id,
        type: 'article_to_article',
        anchorText: target.title,
        location: 'A definir na revisão humana (corpo do artigo)',
        justification: `[Regra local] ${reasons.join(' ')}`,
        relevanceScore,
        scoreBreakdown: {
          thematicRelation,
          contentComplementarity,
          readingIntent,
          editorialCoherence,
          architectureBalance,
        },
        analysisSource: 'local_rules',
        status: 'pending_review',
        notes:
          'Pontuação heurística determinística baseada em categoria, palavras-chave e equilíbrio de links (não é avaliação semântica por IA).',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      existingPairKeys.add(key);
    }
  }

  // 2. Article -> Book proposals (only when article has no active/pending book link yet, matching max 1 rule)
  const articlesWithBookRelation = new Set(
    existingLinks
      .filter((l) => l.type === 'article_to_book' && l.status !== 'rejected')
      .map((l) => l.sourceId)
  );
  for (const source of articles) {
    if (!eligibleIds.has(source.id)) continue;
    if (articlesWithBookRelation.has(source.id)) continue;
    let bestBook: { book: Book; shared: string[]; score: number; breakdown: ScoreBreakdown } | null =
      null;

    for (const book of books) {
      if (!eligibleIds.has(book.id)) continue;
      const key = `${source.id}|${book.id}|article_to_book`;
      if (existingPairKeys.has(key)) continue;

      const shared = computeSharedKeywords(
        [...source.keywords, categoryNameById.get(source.category_id) || ''],
        [book.category, ...book.themes]
      );
      const textOverlap = computeWordOverlap(
        `${source.title} ${source.excerpt} ${source.keywords.join(' ')}`,
        `${book.title} ${book.category} ${book.themes.join(' ')}`
      );

      if (shared.length === 0 && textOverlap < 2) continue;

      const thematicRelation = Math.min(30, 12 + shared.length * 6);
      const contentComplementarity = Math.min(25, 12 + Math.min(13, textOverlap * 3));
      const readingIntent = 15;
      const editorialCoherence = 12;
      const architectureBalance = 7;
      const score =
        thematicRelation +
        contentComplementarity +
        readingIntent +
        editorialCoherence +
        architectureBalance;

      if (!bestBook || score > bestBook.score) {
        bestBook = {
          book,
          shared,
          score,
          breakdown: {
            thematicRelation,
            contentComplementarity,
            readingIntent,
            editorialCoherence,
            architectureBalance,
          },
        };
      }
    }

    if (bestBook && bestBook.score >= 55) {
      const reason =
        bestBook.shared.length > 0
          ? `Temas em comum com o livro: ${bestBook.shared.slice(0, 4).join(', ')}.`
          : `Sobreposição lexical com a proposta temática de "${bestBook.book.title}".`;
      proposals.push({
        id: buildStableLinkId(source.id, bestBook.book.id, 'article_to_book'),
        sourceId: source.id,
        targetId: bestBook.book.id,
        type: 'article_to_book',
        anchorText: bestBook.book.title,
        location: 'A definir na revisão humana (trecho de aprofundamento ou encerramento)',
        justification: `[Regra local] ${reason}`,
        relevanceScore: bestBook.score,
        scoreBreakdown: bestBook.breakdown,
        analysisSource: 'local_rules',
        status: 'pending_review',
        notes:
          'Sugestão opcional (até 1 link contextual para livro por artigo). Exige revisão humana.',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      existingPairKeys.add(`${source.id}|${bestBook.book.id}|article_to_book`);
      articlesWithBookRelation.add(source.id);
    }
  }

  return proposals;
}

export function runEditorialLinkAudit(params: {
  registry: EditorialRegistryState;
  articles: Article[];
  categories: Category[];
  books: Book[];
  links: EditorialLink[];
  rules: EditorialLinkRules;
  nowIso?: string;
}): LinkAuditReport {
  const { registry, articles, categories, books, links, rules } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();

  const articleBySlug = new Map(articles.map((a) => [a.slug, a]));
  const catBySlug = new Map(categories.map((c) => [c.slug, c]));
  const bookBySlug = new Map(books.map((b) => [b.slug, b]));
  const registryById = new Map(registry.items.map((i) => [i.id, i]));
  const registryByPath = new Map<string, EditorialContent>();
  for (const item of registry.items) {
    try {
      const p = new URL(item.canonicalUrl).pathname.replace(/\/+$/, '') || '/';
      registryByPath.set(p, item);
    } catch {
      // Ignore invalid URL here (handled by registry validator)
    }
  }

  const incomingByArticle = new Map<string, string[]>();
  for (const a of articles) incomingByArticle.set(a.id, []);

  const issues: LinkAuditIssue[] = [];
  const allDuplicateLinks: string[] = [];
  const allBrokenLinks: string[] = [];
  const allInvalidTargets: string[] = [];
  const allOverLimit: string[] = [];
  const underReview: string[] = [];

  let totalOutArticle = 0;
  let totalCatLinks = 0;
  let totalBookLinks = 0;
  let totalRelatedCards = 0;

  // First pass: scan HTML links inside every real article body
  const parsedByArticle = new Map<
    string,
    {
      outArticles: string[];
      outCats: string[];
      outBooks: string[];
      duplicates: string[];
      broken: string[];
      invalid: string[];
    }
  >();

  for (const art of articles) {
    const htmlLinks = extractHtmlLinks(art.content || '');
    const seenUrls = new Set<string>();
    const outArticles: string[] = [];
    const outCats: string[] = [];
    const outBooks: string[] = [];
    const duplicates: string[] = [];
    const broken: string[] = [];
    const invalid: string[] = [];

    for (const h of htmlLinks) {
      if (!h.isInternal) continue;

      if (/^https?:\/\//i.test(h.href) && h.href.includes('localhost')) {
        issues.push({
          code: 'inconsistent_url',
          severity: 'warning',
          contentId: art.id,
          message: `Artigo "${art.title}" contém link interno apontando para localhost (${h.href}).`,
        });
      }

      if (seenUrls.has(h.normalizedPath)) {
        duplicates.push(h.normalizedPath);
        allDuplicateLinks.push(`${art.id}:${h.normalizedPath}`);
        issues.push({
          code: 'duplicate_link',
          severity: 'error',
          contentId: art.id,
          message: `Link interno duplicado no artigo "${art.title}": ${h.normalizedPath}.`,
        });
        continue;
      }
      seenUrls.add(h.normalizedPath);

      if (h.normalizedPath.startsWith('/artigos/')) {
        const slug = decodeURIComponent(h.normalizedPath.slice('/artigos/'.length));
        const target = articleBySlug.get(slug);
        if (!target) {
          broken.push(h.normalizedPath);
          allBrokenLinks.push(`${art.id}:${h.normalizedPath}`);
          issues.push({
            code: 'broken_link',
            severity: 'error',
            contentId: art.id,
            message: `Link quebrado no artigo "${art.title}": destino ${h.normalizedPath} não existe.`,
          });
        } else if (target.id === art.id) {
          invalid.push(target.id);
          allInvalidTargets.push(`${art.id}:${target.id}`);
          issues.push({
            code: 'invalid_target',
            severity: 'error',
            contentId: art.id,
            message: `Artigo "${art.title}" contém link para si mesmo.`,
          });
        } else {
          outArticles.push(target.id);
          incomingByArticle.get(target.id)?.push(art.id);
        }
      } else if (h.normalizedPath.startsWith('/categorias/')) {
        const slug = decodeURIComponent(h.normalizedPath.slice('/categorias/'.length));
        const target = catBySlug.get(slug);
        if (!target) {
          broken.push(h.normalizedPath);
          allBrokenLinks.push(`${art.id}:${h.normalizedPath}`);
          issues.push({
            code: 'broken_link',
            severity: 'error',
            contentId: art.id,
            message: `Link de categoria quebrado no artigo "${art.title}": ${h.normalizedPath}.`,
          });
        } else {
          outCats.push(target.id);
        }
      } else if (h.normalizedPath.startsWith('/livros/')) {
        const slug = decodeURIComponent(h.normalizedPath.slice('/livros/'.length));
        const target = bookBySlug.get(slug);
        if (!target) {
          broken.push(h.normalizedPath);
          allBrokenLinks.push(`${art.id}:${h.normalizedPath}`);
          issues.push({
            code: 'broken_link',
            severity: 'error',
            contentId: art.id,
            message: `Link de livro quebrado no artigo "${art.title}": ${h.normalizedPath}.`,
          });
        } else {
          outBooks.push(target.id);
        }
      } else {
        const regTarget = registryByPath.get(h.normalizedPath);
        if (!regTarget) {
          broken.push(h.normalizedPath);
          allBrokenLinks.push(`${art.id}:${h.normalizedPath}`);
          issues.push({
            code: 'broken_link',
            severity: 'error',
            contentId: art.id,
            message: `Link interno não encontrado no registro em "${art.title}": ${h.normalizedPath}.`,
          });
        } else if (regTarget.type === 'page' && regTarget.eligibleForInternalLinking === false) {
          invalid.push(regTarget.id);
          allInvalidTargets.push(`${art.id}:${regTarget.id}`);
          issues.push({
            code: 'non_eligible_target',
            severity: 'warning',
            contentId: art.id,
            message: `Artigo "${art.title}" contém link contextual para página não elegível (${regTarget.title}).`,
          });
        }
      }
    }

    totalOutArticle += outArticles.length;
    totalCatLinks += outCats.length;
    totalBookLinks += outBooks.length;

    parsedByArticle.set(art.id, {
      outArticles,
      outCats,
      outBooks,
      duplicates,
      broken,
      invalid,
    });
  }

  // Check registered links for invalid/non-eligible targets and pending proposals
  for (const link of links) {
    if (!registryById.has(link.sourceId) || !registryById.has(link.targetId)) {
      allInvalidTargets.push(link.id);
      issues.push({
        code: 'invalid_target',
        severity: 'error',
        linkId: link.id,
        contentId: link.sourceId,
        message: `Relação registrada "${link.id}" referencia conteúdo inexistente (${link.sourceId} -> ${link.targetId}).`,
      });
      continue;
    }

    const targetItem = registryById.get(link.targetId)!;
    if (
      targetItem.type === 'page' &&
      targetItem.eligibleForInternalLinking === false &&
      link.status !== 'rejected'
    ) {
      allInvalidTargets.push(link.id);
      issues.push({
        code: 'non_eligible_target',
        severity: 'error',
        linkId: link.id,
        contentId: link.sourceId,
        message: `Relação "${link.id}" aponta para página legal não elegível (${targetItem.title}).`,
      });
    }

    if (link.status === 'proposed' || link.status === 'pending_review') {
      underReview.push(link.id);
      issues.push({
        code: 'pending_proposal',
        severity: 'opportunity',
        linkId: link.id,
        contentId: link.sourceId,
        message: `Proposta pendente de revisão: ${link.sourceId} → ${link.targetId} (${link.type}).`,
      });
    }
  }

  const missingIncomingLinks: string[] = [];
  const missingOutgoingLinks: string[] = [];
  const isolatedArticles: string[] = [];
  const articleRows: ArticleAuditRow[] = [];
  let totalInArticle = 0;

  for (const art of articles) {
    const parsed = parsedByArticle.get(art.id)!;
    const incoming = incomingByArticle.get(art.id) || [];
    totalInArticle += incoming.length;

    const relatedIds = getRelatedArticlesForAudit(art, articles, rules.maxRelatedCards, nowMs);
    totalRelatedCards += relatedIds.length;

    let overLimit = false;
    if (parsed.outArticles.length > rules.maxContextualArticleLinks) {
      overLimit = true;
      allOverLimit.push(art.id);
      issues.push({
        code: 'over_limit_article_links',
        severity: 'warning',
        contentId: art.id,
        message: `Artigo "${art.title}" possui ${parsed.outArticles.length} links contextuais para artigos (limite: ${rules.maxContextualArticleLinks}).`,
      });
    }
    if (parsed.outCats.length > rules.maxContextualCategoryLinks) {
      overLimit = true;
      allOverLimit.push(art.id);
      issues.push({
        code: 'over_limit_category_links',
        severity: 'warning',
        contentId: art.id,
        message: `Artigo "${art.title}" possui ${parsed.outCats.length} links contextuais para categorias (limite: ${rules.maxContextualCategoryLinks}).`,
      });
    }
    if (parsed.outBooks.length > rules.maxContextualBookLinks) {
      overLimit = true;
      allOverLimit.push(art.id);
      issues.push({
        code: 'over_limit_book_links',
        severity: 'warning',
        contentId: art.id,
        message: `Artigo "${art.title}" possui ${parsed.outBooks.length} links contextuais para livros (limite: ${rules.maxContextualBookLinks}).`,
      });
    }

    if (relatedIds.length > rules.maxRelatedCards) {
      issues.push({
        code: 'over_limit_related_cards',
        severity: 'error',
        contentId: art.id,
        message: `Seção de artigos relacionados em "${art.title}" excede ${rules.maxRelatedCards} cartões.`,
      });
    }
    if (relatedIds.includes(art.id)) {
      issues.push({
        code: 'related_includes_self',
        severity: 'error',
        contentId: art.id,
        message: `Artigo "${art.title}" aparece nos próprios relacionados.`,
      });
    }
    if (new Set(relatedIds).size !== relatedIds.length) {
      issues.push({
        code: 'related_duplicate',
        severity: 'error',
        contentId: art.id,
        message: `Artigo "${art.title}" possui duplicação nos artigos relacionados.`,
      });
    }

    const isMissingIn = incoming.length === 0;
    const isMissingOut = parsed.outArticles.length === 0;
    const isolated = isMissingIn && isMissingOut;

    if (isMissingIn) missingIncomingLinks.push(art.id);
    if (isMissingOut) missingOutgoingLinks.push(art.id);
    if (isolated) {
      isolatedArticles.push(art.id);
      issues.push({
        code: 'isolated_article',
        severity: 'warning',
        contentId: art.id,
        message: `Artigo isolado: "${art.title}" não possui links contextuais de entrada nem de saída.`,
      });
    } else {
      if (isMissingIn) {
        issues.push({
          code: 'missing_incoming_links',
          severity: 'opportunity',
          contentId: art.id,
          message: `Artigo "${art.title}" ainda não recebe links contextuais de entrada de outros artigos.`,
        });
      }
      if (isMissingOut) {
        issues.push({
          code: 'missing_outgoing_links',
          severity: 'opportunity',
          contentId: art.id,
          message: `Artigo "${art.title}" ainda não possui links contextuais de saída para outros artigos.`,
        });
      }
    }

    const artUnderReview = links.filter(
      (l) =>
        (l.sourceId === art.id || l.targetId === art.id) &&
        (l.status === 'proposed' || l.status === 'pending_review')
    ).length;

    articleRows.push({
      articleId: art.id,
      title: art.title,
      slug: art.slug,
      categoryId: art.category_id,
      status: art.status,
      outgoingArticleLinks: parsed.outArticles,
      incomingArticleLinks: incoming,
      categoryLinks: parsed.outCats,
      bookLinks: parsed.outBooks,
      relatedCards: relatedIds,
      duplicateLinks: parsed.duplicates,
      brokenLinks: parsed.broken,
      invalidTargets: parsed.invalid,
      overLimit,
      underReview: artUnderReview,
      missingIncomingLinks: isMissingIn,
      missingOutgoingLinks: isMissingOut,
      isolated,
    });
  }

  const countsBySeverity: Record<AuditSeverity, number> = {
    error: 0,
    warning: 0,
    opportunity: 0,
  };
  for (const issue of issues) {
    countsBySeverity[issue.severity] += 1;
  }

  return {
    auditedAt: nowIso,
    outgoingArticleLinks: totalOutArticle,
    incomingArticleLinks: totalInArticle,
    categoryLinks: totalCatLinks,
    bookLinks: totalBookLinks,
    relatedCards: totalRelatedCards,
    duplicateLinks: allDuplicateLinks,
    brokenLinks: allBrokenLinks,
    invalidTargets: allInvalidTargets,
    overLimit: [...new Set(allOverLimit)],
    underReview,
    missingIncomingLinks,
    missingOutgoingLinks,
    isolatedArticles,
    articleRows,
    auditIssues: issues,
    countsBySeverity,
  };
}

export function generatePreArticleReport(params: {
  input: PreArticleReportInput;
  registry: EditorialRegistryState;
  articles: Article[];
  categories: Category[];
  books: Book[];
  nowIso?: string;
}): PreArticleReportResult {
  const { input, articles, categories, books } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const cleanKeywords = input.keywords.map((k) => k.trim()).filter(Boolean);
  const queryText = `${input.title} ${input.topic} ${cleanKeywords.join(' ')}`;
  const catById = new Map(categories.map((c) => [c.id, c]));
  const primaryCategory = catById.get(input.categoryId);

  const similarArticles: PreArticleReportResult['similarArticles'] = [];
  const outboundOpportunities: PreArticleReportResult['outboundOpportunities'] = [];
  const inboundOpportunities: PreArticleReportResult['inboundOpportunities'] = [];
  const complementaryContents: PreArticleReportResult['complementaryContents'] = [];

  for (const art of articles) {
    const sharedKeywords = computeSharedKeywords(cleanKeywords, art.keywords);
    const wordOverlap = computeWordOverlap(queryText, `${art.title} ${art.excerpt}`);
    const sameCategory = art.category_id === input.categoryId;

    if (sharedKeywords.length > 0 || wordOverlap >= 2 || sameCategory) {
      let overlapLevel: 'alta' | 'media' | 'baixa' = 'baixa';
      if (sharedKeywords.length >= 3 || (sameCategory && wordOverlap >= 4)) {
        overlapLevel = 'alta';
      } else if (sharedKeywords.length >= 1 || wordOverlap >= 2) {
        overlapLevel = 'media';
      }

      similarArticles.push({
        id: art.id,
        title: art.title,
        slug: art.slug,
        categoryId: art.category_id,
        sharedKeywords,
        overlapLevel,
      });

      if (overlapLevel !== 'baixa' || sameCategory) {
        complementaryContents.push({
          id: art.id,
          title: art.title,
          type: 'article',
          reason: sameCategory
            ? 'Pertence à mesma categoria editorial.'
            : `Compartilha termos/palavras-chave (${sharedKeywords.slice(0, 3).join(', ') || 'tema correlato'}).`,
        });
        outboundOpportunities.push({
          targetId: art.id,
          title: art.title,
          type: 'article_to_article',
          justification: `[Regra local] ${sharedKeywords.length > 0 ? `Palavras-chave em comum: ${sharedKeywords.join(', ')}.` : 'Mesma categoria editorial.'}`,
        });
        inboundOpportunities.push({
          sourceId: art.id,
          title: art.title,
          justification: `[Regra local] Artigo já publicado pode apontar para o novo conteúdo caso haja aprofundamento complementar.`,
        });
      }
    }
  }

  const highCount = similarArticles.filter((a) => a.overlapLevel === 'alta').length;
  const medCount = similarArticles.filter((a) => a.overlapLevel === 'media').length;
  const cannibalizationRisk: 'alto' | 'medio' | 'baixo' =
    highCount > 0 ? 'alto' : medCount >= 2 ? 'medio' : 'baixo';
  const cannibalizationReason =
    cannibalizationRisk === 'alto'
      ? `Foram encontrados ${highCount} artigo(s) com alta sobreposição de palavras-chave ou título. Recomenda-se revisar o recorte editorial para diferenciar o novo artigo.`
      : cannibalizationRisk === 'medio'
        ? `Existem ${medCount} artigo(s) com proximidade temática moderada. Defina claramente a intenção de leitura distinta.`
        : 'Baixa sobreposição lexical com os artigos já publicados segundo as regras determinísticas locais.';

  const relatedCategories: PreArticleReportResult['relatedCategories'] = [];
  if (primaryCategory) {
    relatedCategories.push({
      id: primaryCategory.id,
      name: primaryCategory.name,
      reason: 'Categoria principal informada para o novo artigo.',
    });
  }
  for (const cat of categories) {
    if (cat.id === input.categoryId) continue;
    const overlap = computeWordOverlap(queryText, `${cat.name} ${cat.description}`);
    if (overlap >= 1 && relatedCategories.length < 3) {
      relatedCategories.push({
        id: cat.id,
        name: cat.name,
        reason: 'Categoria complementar com termos compartilhados (exige validação editorial).',
      });
    }
  }

  const relatedBooks: PreArticleReportResult['relatedBooks'] = [];
  for (const book of books) {
    const shared = computeSharedKeywords(cleanKeywords, [book.category, ...book.themes]);
    const overlap = computeWordOverlap(queryText, `${book.title} ${book.category} ${book.themes.join(' ')}`);
    if (shared.length > 0 || overlap >= 1) {
      relatedBooks.push({
        id: book.id,
        title: book.title,
        reason:
          shared.length > 0
            ? `Temas compartilhados: ${shared.slice(0, 3).join(', ')}.`
            : `Afinidade lexical com o foco editorial de "${book.title}".`,
      });
    }
  }

  const editorialGaps: string[] = [];
  if (articles.filter((a) => a.category_id === input.categoryId).length <= 2) {
    editorialGaps.push(
      `A categoria "${primaryCategory?.name || input.categoryId}" possui poucos artigos publicados; há oportunidade de fortalecimento temático.`
    );
  }
  if (cleanKeywords.length === 0) {
    editorialGaps.push('Nenhuma palavra-chave informada: adicione termos para melhorar o diagnóstico.');
  }

  return {
    generatedAt: nowIso,
    analysisSource: 'local_rules',
    disclaimer:
      'Diagnóstico gerado exclusivamente por regras determinísticas locais (sem API de IA paga). A decisão editorial pertence à autora.',
    input: { ...input, keywords: cleanKeywords },
    similarArticles: similarArticles.slice(0, 8),
    cannibalizationRisk,
    cannibalizationReason,
    complementaryContents: complementaryContents.slice(0, 6),
    relatedCategories,
    relatedBooks: relatedBooks.slice(0, 3),
    outboundOpportunities: outboundOpportunities.slice(0, 4),
    inboundOpportunities: inboundOpportunities.slice(0, 6),
    editorialGaps,
  };
}

export function buildAssistedAiPromptTemplate(params: {
  report: PreArticleReportResult;
  articles: Article[];
  books: Book[];
}): string {
  const { report, articles, books } = params;
  const rules = DEFAULT_EDITORIAL_LINK_RULES;
  return [
    'ANÁLISE EDITORIAL ASSISTIDA — PROMPT MAESTRO (uso manual no Google AI Studio — sem API de produção)',
    'Princípio: A IA propõe; o software valida e o humano aprova antes de qualquer aplicação.',
    '',
    `Tema / Título proposto: ${report.input.title || report.input.topic}`,
    `Categoria selecionada: ${report.input.categoryId}`,
    `Palavras-chave: ${report.input.keywords.join(', ') || '(não informadas)'}`,
    '',
    'Regras e limites editoriais obrigatórios:',
    `- Artigo → Artigo: entre ${rules.recommendedMinArticleLinks} e ${rules.maxContextualArticleLinks} links contextuais por artigo.`,
    `- Artigo → Categoria: máximo ${rules.maxContextualCategoryLinks} links contextuais.`,
    `- Artigo → Livro: máximo ${rules.maxContextualBookLinks} link contextual.`,
    `- Cartões relacionados: máximo ${rules.maxRelatedCards} por artigo.`,
    '- Proibido: auto-links, links duplicados para o mesmo destino, URLs inventadas e links para páginas legais (Privacidade / Termos).',
    '- Só proponha relações com justificativa editorial real e âncora natural; não force links artificiais.',
    '',
    'Avalie usando os critérios ponderados (0–100):',
    `- Relação temática (${rules.weights.thematicRelation}%)`,
    `- Complementaridade dos conteúdos (${rules.weights.contentComplementarity}%)`,
    `- Intenção de leitura (${rules.weights.readingIntent}%)`,
    `- Contexto e coerência editorial (${rules.weights.editorialCoherence}%)`,
    `- Equilíbrio da arquitetura (${rules.weights.architectureBalance}%)`,
    '',
    'Classificação obrigatória de prioridade:',
    '- 85–100: PRIORIDADE ALTA',
    '- 70–84: PRIORIDADE BOA',
    '- 50–69: REVISÃO EDITORIAL',
    '- 0–49 (ou justificativa vazia): DESCARTAR / NÃO PRIORIZAR',
    '',
    'Inventário real existente (artigos):',
    ...articles.map((a) => `- [${a.id}] ${a.title} (/artigos/${a.slug}) | Cat: ${a.category_id}`),
    '',
    'Inventário real existente (livros):',
    ...books.map((b) => `- [${b.id}] ${b.title} (/livros/${b.slug})`),
    '',
    'Para importar manualmente no painel (Aba Alterações), devolva JSON compatível com:',
    'schemaVersion: 1, analysisSource: "assisted_ai", analysisType, contentId, relatedContentIds, summary, recommendations, proposals[].',
    'Responda apenas com justificativas editoriais reais, riscos de sobreposição e sugestões de âncora e localização.',
  ].join('\n');
}

export function validateEditorialLinksStore(
  store: unknown,
  registry: EditorialRegistryState
): EditorialArchitectureValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!store || typeof store !== 'object' || Array.isArray(store)) {
    return { valid: false, errors: ['data/editorial-links.json deve ser um objeto JSON.'], warnings };
  }
  const s = store as Partial<EditorialLinksStore>;
  if (s.schemaVersion !== EDITORIAL_ARCHITECTURE_SCHEMA_VERSION) {
    errors.push(
      `schemaVersion inválido em editorial-links.json (recebido: ${String(s.schemaVersion)}).`
    );
  }
  if (!s.rules || typeof s.rules !== 'object') {
    errors.push('Objeto "rules" ausente em editorial-links.json.');
  } else {
    const w = s.rules.weights;
    if (
      !w ||
      w.thematicRelation +
        w.contentComplementarity +
        w.readingIntent +
        w.editorialCoherence +
        w.architectureBalance !==
        100
    ) {
      errors.push('A soma dos pesos da matriz de relevância em "rules.weights" deve ser 100.');
    }
    if (s.rules.maxContextualArticleLinks < 1 || s.rules.maxRelatedCards < 1) {
      errors.push('Os limites editoriais em "rules" devem ser números inteiros positivos.');
    }
  }
  if (!Array.isArray(s.links)) {
    return { valid: false, errors: [...errors, 'Campo "links" deve ser um array.'], warnings };
  }

  const registryById = new Map(registry.items.map((i) => [i.id, i]));
  const seenIds = new Set<string>();
  const seenPairs = new Set<string>();

  for (let i = 0; i < s.links.length; i += 1) {
    const l = s.links[i] as Partial<EditorialLink>;
    const label = l?.id ? `"${l.id}"` : `índice ${i}`;
    if (!l || typeof l !== 'object') {
      errors.push(`Link no ${label} inválido.`);
      continue;
    }
    if (typeof l.id !== 'string' || !l.id.trim()) {
      errors.push(`Link no índice ${i} está sem "id".`);
    } else if (seenIds.has(l.id)) {
      errors.push(`ID de link duplicado: "${l.id}".`);
    } else {
      seenIds.add(l.id);
    }

    if (!l.type || !VALID_LINK_TYPES.includes(l.type)) {
      errors.push(`Link ${label} possui type inválido: "${String(l.type)}".`);
    }
    if (!l.status || !VALID_LINK_STATUSES.includes(l.status)) {
      errors.push(`Link ${label} possui status inválido: "${String(l.status)}".`);
    }
    if (!l.analysisSource || !VALID_ANALYSIS_SOURCES.includes(l.analysisSource)) {
      errors.push(`Link ${label} possui analysisSource inválido: "${String(l.analysisSource)}".`);
    }
    if (!l.sourceId || !registryById.has(l.sourceId)) {
      errors.push(`Link ${label} possui sourceId inexistente no registro: "${String(l.sourceId)}".`);
    }
    if (!l.targetId || !registryById.has(l.targetId)) {
      errors.push(`Link ${label} possui targetId inexistente no registro: "${String(l.targetId)}".`);
    } else {
      const target = registryById.get(l.targetId)!;
      if (target.type === 'page' && target.eligibleForInternalLinking === false) {
        errors.push(`Link ${label} aponta para página legal não elegível ("${target.id}").`);
      }
    }
    if (l.sourceId && l.targetId && l.sourceId === l.targetId) {
      errors.push(`Link ${label} não pode apontar para si mesmo.`);
    }
    if (l.sourceId && l.targetId && l.type) {
      const pairKey = `${l.sourceId}|${l.targetId}|${l.type}`;
      if (seenPairs.has(pairKey)) {
        errors.push(`Relação duplicada detectada: ${pairKey} (${label}).`);
      } else {
        seenPairs.add(pairKey);
      }
    }
    if (
      l.relevanceScore !== null &&
      l.relevanceScore !== undefined &&
      (typeof l.relevanceScore !== 'number' || l.relevanceScore < 0 || l.relevanceScore > 100)
    ) {
      errors.push(`Link ${label} possui relevanceScore fora da faixa 0..100.`);
    }
    if (typeof l.createdAt !== 'string' || Number.isNaN(Date.parse(l.createdAt))) {
      errors.push(`Link ${label} possui createdAt inválido.`);
    }
    if (typeof l.updatedAt !== 'string' || Number.isNaN(Date.parse(l.updatedAt))) {
      errors.push(`Link ${label} possui updatedAt inválido.`);
    }
    if (typeof l.justification !== 'string' || !l.justification.trim()) {
      warnings.push(`Link ${label} não possui justificativa preenchida.`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function validateEditorialAnalysesStore(
  store: unknown,
  registry: EditorialRegistryState
): EditorialArchitectureValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!store || typeof store !== 'object' || Array.isArray(store)) {
    return { valid: false, errors: ['data/editorial-analyses.json deve ser um objeto JSON.'], warnings };
  }
  const s = store as Partial<EditorialAnalysesStore>;
  if (s.schemaVersion !== EDITORIAL_ARCHITECTURE_SCHEMA_VERSION) {
    errors.push(`schemaVersion inválido em editorial-analyses.json.`);
  }
  if (!Array.isArray(s.analyses)) {
    return { valid: false, errors: [...errors, 'Campo "analyses" deve ser um array.'], warnings };
  }

  const registryIds = new Set(registry.items.map((i) => i.id));
  const seenIds = new Set<string>();
  const validTypes = new Set([
    'pre_article',
    'post_publish_inbound',
    'cluster_gap',
    'assisted_ai_export',
  ]);

  for (let i = 0; i < s.analyses.length; i += 1) {
    const a = s.analyses[i] as Partial<EditorialAnalysis>;
    const label = a?.id ? `"${a.id}"` : `índice ${i}`;
    if (!a || typeof a.id !== 'string' || !a.id.trim()) {
      errors.push(`Análise no índice ${i} está sem "id".`);
      continue;
    }
    if (seenIds.has(a.id)) errors.push(`ID de análise duplicado: "${a.id}".`);
    seenIds.add(a.id);

    if (!a.analysisType || !validTypes.has(a.analysisType)) {
      errors.push(`Análise ${label} possui analysisType inválido.`);
    }
    if (!a.analysisSource || !VALID_ANALYSIS_SOURCES.includes(a.analysisSource)) {
      errors.push(`Análise ${label} possui analysisSource inválido.`);
    }
    if (!Array.isArray(a.relatedContentIds)) {
      errors.push(`Análise ${label} possui relatedContentIds inválido.`);
    } else {
      for (const rid of a.relatedContentIds) {
        if (!registryIds.has(rid)) {
          errors.push(`Análise ${label} referencia conteúdo inexistente: "${rid}".`);
        }
      }
    }
    if (typeof a.createdAt !== 'string' || Number.isNaN(Date.parse(a.createdAt))) {
      errors.push(`Análise ${label} possui createdAt inválido.`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function validateEditorialHistoryStore(
  store: unknown
): EditorialArchitectureValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!store || typeof store !== 'object' || Array.isArray(store)) {
    return { valid: false, errors: ['data/editorial-link-history.json deve ser um objeto JSON.'], warnings };
  }
  const s = store as Partial<EditorialHistoryStore>;
  if (s.schemaVersion !== EDITORIAL_ARCHITECTURE_SCHEMA_VERSION) {
    errors.push(`schemaVersion inválido em editorial-link-history.json.`);
  }
  if (!Array.isArray(s.events)) {
    return { valid: false, errors: [...errors, 'Campo "events" deve ser um array.'], warnings };
  }

  const seenIds = new Set<string>();
  for (let i = 0; i < s.events.length; i += 1) {
    const ev = s.events[i] as Partial<EditorialHistoryEvent>;
    const label = ev?.id ? `"${ev.id}"` : `índice ${i}`;
    if (!ev || typeof ev.id !== 'string' || !ev.id.trim()) {
      errors.push(`Evento no índice ${i} está sem "id".`);
      continue;
    }
    if (seenIds.has(ev.id)) errors.push(`ID de evento duplicado: "${ev.id}".`);
    seenIds.add(ev.id);

    if (!ev.action || !VALID_HISTORY_ACTIONS.includes(ev.action)) {
      errors.push(`Evento ${label} possui action inválida: "${String(ev.action)}".`);
    }
    if (typeof ev.createdAt !== 'string' || Number.isNaN(Date.parse(ev.createdAt))) {
      errors.push(`Evento ${label} possui createdAt inválido.`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function applyEditorialLinkDecision(params: {
  linksStore: EditorialLinksStore;
  historyStore: EditorialHistoryStore;
  linkId: string;
  nextStatus: Extract<EditorialLinkStatus, 'approved' | 'rejected' | 'deferred' | 'pending_review'>;
  notes?: string;
  nowIso?: string;
}): {
  linksStore: EditorialLinksStore;
  historyStore: EditorialHistoryStore;
  updatedLink: EditorialLink;
} {
  const { linksStore, historyStore, linkId, nextStatus, notes } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const idx = linksStore.links.findIndex((l) => l.id === linkId);
  if (idx === -1) {
    throw new Error('Proposta de link não encontrada.');
  }
  const current = linksStore.links[idx];
  if (current.status === 'implemented') {
    throw new Error('Links já implementados nos artigos não podem ter o estado revertido por aqui.');
  }

  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 600) : current.notes;
  const updatedLink: EditorialLink = {
    ...current,
    status: nextStatus,
    notes: cleanNotes,
    updatedAt: nowIso,
    ...(nextStatus === 'approved' ? { approvedAt: nowIso } : {}),
    ...(nextStatus === 'rejected' ? { rejectedAt: nowIso } : {}),
  };

  const nextLinks = [...linksStore.links];
  nextLinks[idx] = updatedLink;

  const actionMap: Record<typeof nextStatus, EditorialHistoryAction> = {
    approved: 'proposal_approved',
    rejected: 'proposal_rejected',
    deferred: 'proposal_deferred',
    pending_review: 'proposal_created',
  };

  const event: EditorialHistoryEvent = {
    id: `hist-${linkId}-${Date.now()}`,
    action: actionMap[nextStatus],
    linkId,
    contentId: current.sourceId,
    previousStatus: current.status,
    nextStatus,
    note: cleanNotes || `Decisão editorial: ${current.status} → ${nextStatus}.`,
    actor: 'human_admin',
    createdAt: nowIso,
  };

  const pendingProposals = nextLinks.filter(
    (l) => l.status === 'proposed' || l.status === 'pending_review'
  ).length;

  return {
    linksStore: {
      ...linksStore,
      links: nextLinks,
      lastAuditSummary: linksStore.lastAuditSummary
        ? { ...linksStore.lastAuditSummary, pendingProposals }
        : null,
    },
    historyStore: {
      ...historyStore,
      events: [event, ...historyStore.events],
    },
    updatedLink,
  };
}

export function normalizeUrlForComparison(url: string): string {
  return normalizeComparableUrl(url);
}
