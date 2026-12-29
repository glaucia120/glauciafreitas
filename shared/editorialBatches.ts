import type {
  EditorialAnalysisSource,
  EditorialLink,
  EditorialLinkRules,
  ScoreBreakdown,
  EditorialLinkType,
  EditorialLinksStore,
} from './editorialArchitecture.ts';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  extractHtmlLinks,
} from './editorialArchitecture.ts';
import {
  sha256Hex,
  type EditorialLinkChange,
  type EditorialLinkChangeMode,
  type PublishedFileHashes,
  type ValidationOutcome,
} from './editorialLinkChanges.ts';
import type { EditorialRegistryState } from './editorialRegistry.ts';
import { sanitizeEditorialHtml } from './sanitize.ts';
import type { Article } from './types.ts';

export const EDITORIAL_BATCHES_SCHEMA_VERSION = 1;

export type EditorialPriorityTier = 'high' | 'good' | 'review' | 'discard';

export type EditorialBatchCategory =
  | 'priority_articles'
  | 'priority_books'
  | 'review_candidates'
  | 'discard_flagged';

export type EditorialBatchStatus =
  | 'ready_for_review'
  | 'partially_approved'
  | 'approved'
  | 'discard_review'
  | 'applied';

export type EditorialBatchItemStatus =
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'skipped_discard'
  | 'applied'
  | 'conflict';

export interface EditorialBatchLimitProjection {
  articleLinksBefore: number;
  articleLinksAfter: number;
  maxArticleLinks: number;
  categoryLinksBefore: number;
  categoryLinksAfter: number;
  maxCategoryLinks: number;
  bookLinksBefore: number;
  bookLinksAfter: number;
  maxBookLinks: number;
  withinLimits: boolean;
}

export interface EditorialBatchItem {
  id: string;
  linkId: string;
  /** Deterministic reference to the future EditorialLinkChange record when prepared/authorized for write. */
  plannedChangeId: string;
  articleId: string;
  articleTitle: string;
  articleSlug: string;
  targetId: string;
  targetTitle: string;
  targetUrl: string;
  linkType: EditorialLinkType;
  relevanceScore: number | null;
  scoreOrigin: EditorialAnalysisSource;
  scoreBreakdown: ScoreBreakdown | null;
  priorityTier: EditorialPriorityTier;
  priorityLabel: string;
  justification: string;
  editorialRiskFlag: string | null;
  anchorText: string;
  anchorBlock: number | null;
  anchorTotalBlocks: number;
  anchorOccurrences: number;
  anchorIsDisclaimer: boolean;
  insertionMode: EditorialLinkChangeMode;
  excerptOriginal: string;
  excerptProposed: string;
  beforeHash: string;
  afterHash: string;
  beforeFileHashes: PublishedFileHashes;
  limitProjection: EditorialBatchLimitProjection;
  targetIncomingBefore: number;
  targetIncomingAfter: number;
  status: EditorialBatchItemStatus;
  decisionNotes: string;
  reviewedAt?: string;
  appliedAt?: string;
  conflictReason?: string;
}

export interface EditorialBatch {
  id: string;
  order: number;
  title: string;
  description: string;
  category: EditorialBatchCategory;
  status: EditorialBatchStatus;
  requiresHumanReview: boolean;
  recommendedForPreparation: boolean;
  executionOrderNote: string;
  articlesInvolved: string[];
  risks: string[];
  dependencies: string[];
  items: EditorialBatchItem[];
  createdAt: string;
  updatedAt: string;
}

export type EditorialBatchHistoryAction =
  | 'batch_plan_generated'
  | 'item_approved'
  | 'item_rejected'
  | 'item_reset_to_review'
  | 'item_applied'
  | 'item_conflict';

export interface EditorialBatchHistoryEvent {
  id: string;
  action: EditorialBatchHistoryAction;
  batchId: string;
  itemId?: string;
  linkId?: string;
  articleId?: string;
  previousStatus?: EditorialBatchItemStatus;
  nextStatus?: EditorialBatchItemStatus;
  note: string;
  actor: 'human_admin' | 'local_script';
  createdAt: string;
}

export interface EditorialBatchesSummary {
  totalPendingProposals: number;
  byPriority: Record<EditorialPriorityTier, number>;
  totalBatches: number;
  recommendedBatchesCount: number;
  preparedItemsCount: number;
  approvedItemsCount: number;
  rejectedItemsCount: number;
  skippedDiscardCount: number;
  appliedItemsCount: number;
}

export interface EditorialBatchesStore {
  schemaVersion: number;
  baselineHashes: {
    articlesTs: string;
    storeJson: string;
    editorialRegistryJson: string;
    editorialLinksJson: string;
    editorialLinkChangesJson: string;
  };
  appliedPilotReference: {
    changeId: string;
    linkId: string;
    articleId: string;
    targetId: string;
    targetUrl: string;
    note: string;
  } | null;
  summary: EditorialBatchesSummary;
  batches: EditorialBatch[];
  history: EditorialBatchHistoryEvent[];
  createdAt: string;
  updatedAt: string;
}

const VALID_PRIORITY_TIERS: readonly EditorialPriorityTier[] = ['high', 'good', 'review', 'discard'];
const VALID_BATCH_ITEM_STATUSES: readonly EditorialBatchItemStatus[] = [
  'pending_review',
  'approved',
  'rejected',
  'skipped_discard',
  'applied',
  'conflict',
];
const VALID_BATCH_STATUSES: readonly EditorialBatchStatus[] = [
  'ready_for_review',
  'partially_approved',
  'approved',
  'discard_review',
  'applied',
];
const VALID_LINK_TYPES: readonly EditorialLinkType[] = [
  'article_to_article',
  'article_to_category',
  'article_to_book',
  'category_to_category',
  'category_to_article',
  'book_to_article',
  'book_to_category',
];

const PRIORITY_LABELS: Record<EditorialPriorityTier, string> = {
  high: 'PRIORIDADE ALTA (85–100)',
  good: 'PRIORIDADE BOA (70–84)',
  review: 'REVISÃO (50–69)',
  discard: 'DESCARTAR / JUSTIFICATIVA INSUFICIENTE',
};

/**
 * Curated natural Portuguese anchor candidates per target ID, ordered from most specific
 * to more general. Never invents editorial claims — only inspects exact plain text already
 * present inside published articles.
 */
const NATURAL_ANCHOR_CANDIDATES: Record<string, string[]> = {
  'art-habitos-constantes': [
    'hábitos saudáveis',
    'construir hábitos',
    'rotina saudável',
    'novos hábitos',
    'hábitos',
    'rotina',
  ],
  'art-pausas-mente-acelerada': [
    'pequenas pausas',
    'desacelerar a mente',
    'mente acelerada',
    'desacelerar',
    'pausas',
  ],
  'art-cinco-pilares-equilibrio': [
    'cinco pilares',
    'vida equilibrada',
    'qualidade de vida',
    'equilíbrio',
    'bem-estar',
  ],
  'art-autoconhecimento-escolhas': [
    'autoconhecimento',
    'fazer escolhas',
    'suas escolhas',
    'escolhas conscientes',
  ],
  'art-prato-equilibrado': [
    'prato equilibrado',
    'alimentação equilibrada',
    'alimentação saudável',
    'alimentação',
  ],
  'art-pensamentos-negativos': [
    'pensamentos negativos',
    'padrões de pensamento',
    'pensamentos',
  ],
  'art-higiene-do-sono': [
    'higiene do sono',
    'qualidade do sono',
    'noite de sono',
    'sono',
    'descanso',
  ],
  'art-talentos-habilidades': [
    'talentos',
    'habilidades',
    'pontos fortes',
    'potencial',
  ],
  'book-bem-estar': ['bem-estar', 'vida equilibrada', 'equilíbrio'],
  'book-emagreca': ['emagrecimento', 'hábitos saudáveis', 'rotina saudável', 'alimentação saudável'],
  'book-ansiedade': ['ansiedade', 'saúde emocional', 'mente acelerada', 'pensamentos negativos'],
};

/**
 * Terms that describe the source article itself and would create a misleading self-referential
 * anchor if linked to a different target article.
 */
const SOURCE_SELF_ANCHOR_EXCLUSIONS: Record<string, Set<string>> = {
  'art-autoconhecimento-escolhas': new Set(['autoconhecimento', 'fazer escolhas', 'suas escolhas']),
  'art-habitos-constantes': new Set(['hábitos saudáveis', 'construir hábitos', 'hábitos']),
  'art-cinco-pilares-equilibrio': new Set(['cinco pilares', 'vida equilibrada', 'equilíbrio', 'bem-estar']),
  'art-higiene-do-sono': new Set(['higiene do sono', 'qualidade do sono', 'sono']),
  'art-pausas-mente-acelerada': new Set(['pequenas pausas', 'desacelerar a mente', 'mente acelerada', 'pausas']),
  'art-pensamentos-negativos': new Set(['pensamentos negativos', 'pensamentos']),
  'art-prato-equilibrado': new Set(['prato equilibrado', 'alimentação equilibrada']),
  'art-talentos-habilidades': new Set(['talentos', 'habilidades']),
};

/**
 * Known weak cross-topic lexical matches emitted by deterministic Phase 2 rules.
 * Flagged transparently without altering original relevance scores.
 */
const WEAK_LEXICAL_PAIR_FLAGS: Record<string, string> = {
  'art-higiene-do-sono__book-emagreca':
    'Sobreposição lexical fraca entre sono e emagrecimento; risco de link artificial fora da intenção de leitura.',
  'art-talentos-habilidades__book-ansiedade':
    'Sobreposição lexical fraca entre talentos/habilidades e ansiedade; relação editorial não natural.',
};

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripPlainText(value: string): string {
  return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeRelativePath(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname.replace(/\/+$/, '') || '/';
  } catch {
    const clean = url.split('?')[0].split('#')[0].replace(/\/+$/, '');
    return clean.startsWith('/') ? clean : `/${clean}`;
  }
}

export function isLocalJustificationEmpty(justification: string): boolean {
  const cleaned = justification.replace(/^\[Regra local\]\s*/i, '').trim();
  return cleaned.length < 10;
}

/**
 * Classifies a pending proposal strictly using the existing project relevanceScore
 * and justification text. Never invents or alters numeric scores.
 */
export function classifyPendingProposal(link: EditorialLink): {
  priorityTier: EditorialPriorityTier;
  priorityLabel: string;
  editorialRiskFlag: string | null;
} {
  const pairKey = `${link.sourceId}__${link.targetId}`;
  const weakLexicalFlag = WEAK_LEXICAL_PAIR_FLAGS[pairKey] || null;
  const emptyJustification = isLocalJustificationEmpty(link.justification || '');

  if (emptyJustification) {
    return {
      priorityTier: 'discard',
      priorityLabel: PRIORITY_LABELS.discard,
      editorialRiskFlag:
        'Justificativa automática vazia ("[Regra local] "). Exige justificativa editorial humana ou descarte.',
    };
  }

  if (weakLexicalFlag) {
    return {
      priorityTier: 'discard',
      priorityLabel: PRIORITY_LABELS.discard,
      editorialRiskFlag: weakLexicalFlag,
    };
  }

  const score = link.relevanceScore;
  if (score === null || score < 50) {
    return {
      priorityTier: 'discard',
      priorityLabel: PRIORITY_LABELS.discard,
      editorialRiskFlag:
        score === null
          ? 'Sem pontuação registrada; exige revisão editorial manual antes de priorizar.'
          : `Pontuação abaixo de 50 (${score}/100); não priorizar sem justificativa humana.`,
    };
  }

  if (score >= 85) {
    return {
      priorityTier: 'high',
      priorityLabel: PRIORITY_LABELS.high,
      editorialRiskFlag: null,
    };
  }
  if (score >= 70) {
    return {
      priorityTier: 'good',
      priorityLabel: PRIORITY_LABELS.good,
      editorialRiskFlag: null,
    };
  }
  return {
    priorityTier: 'review',
    priorityLabel: PRIORITY_LABELS.review,
    editorialRiskFlag: null,
  };
}

interface AnchorMatchResult {
  anchorText: string;
  anchorBlock: number | null;
  anchorTotalBlocks: number;
  anchorOccurrences: number;
  anchorIsDisclaimer: boolean;
  insertionMode: EditorialLinkChangeMode;
}

function isDisclaimerParagraph(blockHtml: string): boolean {
  return /orientações têm caráter informativo|não substitui|avaliação de médico|psicólogo ou médico qualificado|procurar um psicólogo/i.test(
    blockHtml
  );
}

/**
 * Inspects exact plain text outside <a>, headings, and <strong> tags to choose the most
 * natural existing anchor phrase, or falls back transparently to `paragraph_append`.
 */
export function selectNaturalAnchorForPair(params: {
  articleHtml: string;
  sourceId: string;
  targetId: string;
  targetTitle: string;
}): AnchorMatchResult {
  const { articleHtml, sourceId, targetId, targetTitle } = params;
  const blocks = articleHtml
    .split(/\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  const candidates = NATURAL_ANCHOR_CANDIDATES[targetId] || [];
  const excluded = SOURCE_SELF_ANCHOR_EXCLUSIONS[sourceId] || new Set<string>();

  for (const rawTerm of candidates) {
    if (excluded.has(rawTerm.toLowerCase())) continue;
    const needle = rawTerm.toLowerCase();
    let totalOccurrences = 0;
    let firstNonDisclaimer: {
      exact: string;
      block: number;
      disclaimer: boolean;
    } | null = null;
    let firstDisclaimer: {
      exact: string;
      block: number;
      disclaimer: boolean;
    } | null = null;

    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (!/^<p\b/i.test(b)) continue;
      const disclaimer = isDisclaimerParagraph(b);
      const tokens = b.split(/(<[^>]+>)/g);
      let insideA = false;
      let insideStrong = false;
      for (const tok of tokens) {
        if (tok.startsWith('<')) {
          if (/^<a\b/i.test(tok)) insideA = true;
          else if (/^<\/a\b/i.test(tok)) insideA = false;
          else if (/^<strong\b/i.test(tok)) insideStrong = true;
          else if (/^<\/strong\b/i.test(tok)) insideStrong = false;
          continue;
        }
        if (insideA) continue;
        const lower = tok.toLowerCase();
        let pos = 0;
        while ((pos = lower.indexOf(needle, pos)) !== -1) {
          const before = pos > 0 ? tok[pos - 1] : ' ';
          const after = pos + needle.length < tok.length ? tok[pos + needle.length] : ' ';
          const isWordBoundary =
            !/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after);
          if (isWordBoundary) {
            totalOccurrences += 1;
            if (!insideStrong) {
              const exact = tok.slice(pos, pos + needle.length);
              if (!disclaimer && !firstNonDisclaimer) {
                firstNonDisclaimer = { exact, block: i + 1, disclaimer: false };
              } else if (disclaimer && !firstDisclaimer) {
                firstDisclaimer = { exact, block: i + 1, disclaimer: true };
              }
            }
          }
          pos += needle.length;
        }
      }
    }

    const picked = firstNonDisclaimer || firstDisclaimer;
    if (picked) {
      return {
        anchorText: picked.exact,
        anchorBlock: picked.block,
        anchorTotalBlocks: blocks.length,
        anchorOccurrences: totalOccurrences,
        anchorIsDisclaimer: picked.disclaimer,
        insertionMode: 'anchor_wrap',
      };
    }
  }

  return {
    anchorText: stripPlainText(targetTitle).slice(0, 140),
    anchorBlock: null,
    anchorTotalBlocks: blocks.length,
    anchorOccurrences: 0,
    anchorIsDisclaimer: false,
    insertionMode: 'paragraph_append',
  };
}

/**
 * Generates proposed HTML + crisp single-block excerpt mirroring `shared/editorialLinkChanges.ts`
 * so `beforeHash` and `afterHash` match Phase 3/4 bit-for-bit.
 */
export function buildBatchProposedHtml(params: {
  originalHtml: string;
  targetPath: string;
  anchorText: string;
  insertionMode: EditorialLinkChangeMode;
  targetBlock?: number | null;
  customParagraphHtml?: string;
}): {
  sanitizedOriginal: string;
  proposedHtml: string;
  insertionMode: EditorialLinkChangeMode;
  excerptOriginal: string;
  excerptProposed: string;
} {
  const sanitizedOriginal = sanitizeEditorialHtml(params.originalHtml);
  const cleanAnchor = stripPlainText(params.anchorText).slice(0, 160);
  const safeHref = escapeHtmlText(params.targetPath);

  if (params.insertionMode === 'anchor_wrap' && cleanAnchor.length >= 3) {
    const blocks = sanitizedOriginal
      .split(/\n+/)
      .map((b) => b.trim())
      .filter(Boolean);
    const lowerAnchor = cleanAnchor.toLowerCase();
    const explicitBlockIdx =
      typeof params.targetBlock === 'number' && Number.isInteger(params.targetBlock) && params.targetBlock >= 1
        ? params.targetBlock - 1
        : null;
    let replaced = false;
    let excerptOriginal = '';
    let excerptProposed = '';

    const updatedBlocks = blocks.map((block, blockIdx) => {
      if (replaced || !/^<p\b/i.test(block)) return block;
      if (explicitBlockIdx !== null && blockIdx !== explicitBlockIdx) return block;
      const tokens = block.split(/(<[^>]+>)/g);
      let insideA = false;
      let insideStrong = false;
      let blockReplaced = false;

      const updatedTokens = tokens.map((tok) => {
        if (tok.startsWith('<')) {
          if (/^<a\b/i.test(tok)) insideA = true;
          else if (/^<\/a\b/i.test(tok)) insideA = false;
          else if (/^<strong\b/i.test(tok)) insideStrong = true;
          else if (/^<\/strong\b/i.test(tok)) insideStrong = false;
          return tok;
        }
        if (blockReplaced || insideA || insideStrong) return tok;
        const lower = tok.toLowerCase();
        let idx = 0;
        while ((idx = lower.indexOf(lowerAnchor, idx)) !== -1) {
          const before = idx > 0 ? tok[idx - 1] : ' ';
          const after = idx + cleanAnchor.length < tok.length ? tok[idx + cleanAnchor.length] : ' ';
          const isWordBoundary =
            !/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after);
          if (isWordBoundary) {
            blockReplaced = true;
            const exact = tok.slice(idx, idx + cleanAnchor.length);
            return `${tok.slice(0, idx)}<a href="${safeHref}">${exact}</a>${tok.slice(idx + cleanAnchor.length)}`;
          }
          idx += cleanAnchor.length;
        }
        return tok;
      });

      if (blockReplaced) {
        replaced = true;
        excerptOriginal = block;
        excerptProposed = updatedTokens.join('');
        return updatedTokens.join('');
      }
      return block;
    });

    if (replaced) {
      return {
        sanitizedOriginal,
        proposedHtml: sanitizeEditorialHtml(updatedBlocks.join('\n')),
        insertionMode: 'anchor_wrap',
        excerptOriginal,
        excerptProposed,
      };
    }

    if (explicitBlockIdx !== null) {
      throw new Error(
        `Âncora "${cleanAnchor}" não encontrada exatamente no Bloco #${params.targetBlock} solicitado.`
      );
    }
  }

  const customAddition = params.customParagraphHtml
    ? sanitizeEditorialHtml(params.customParagraphHtml).trim()
    : '';
  const addition =
    customAddition ||
    `<p>Para aprofundar este tema, leia também <a href="${safeHref}">${escapeHtmlText(cleanAnchor || params.targetPath)}</a>.</p>`;
  const proposedHtml = sanitizeEditorialHtml(`${sanitizedOriginal.trim()}\n${addition}`);
  return {
    sanitizedOriginal,
    proposedHtml,
    insertionMode: 'paragraph_append',
    excerptOriginal: '(novo parágrafo ao final do artigo)',
    excerptProposed: addition,
  };
}

function countLinksByType(html: string): {
  articleLinks: number;
  categoryLinks: number;
  bookLinks: number;
  paths: Set<string>;
} {
  const links = extractHtmlLinks(html);
  let articleLinks = 0;
  let categoryLinks = 0;
  let bookLinks = 0;
  const paths = new Set<string>();
  for (const l of links) {
    if (!l.isInternal) continue;
    paths.add(l.normalizedPath);
    if (l.normalizedPath.startsWith('/artigos/')) articleLinks += 1;
    else if (l.normalizedPath.startsWith('/categorias/')) categoryLinks += 1;
    else if (l.normalizedPath.startsWith('/livros/')) bookLinks += 1;
  }
  return { articleLinks, categoryLinks, bookLinks, paths };
}

function computeSummary(batches: EditorialBatch[]): EditorialBatchesSummary {
  const byPriority: Record<EditorialPriorityTier, number> = {
    high: 0,
    good: 0,
    review: 0,
    discard: 0,
  };
  let totalPendingProposals = 0;
  let preparedItemsCount = 0;
  let approvedItemsCount = 0;
  let rejectedItemsCount = 0;
  let skippedDiscardCount = 0;
  let appliedItemsCount = 0;

  for (const batch of batches) {
    for (const item of batch.items) {
      totalPendingProposals += 1;
      byPriority[item.priorityTier] += 1;
      if (item.status === 'pending_review') preparedItemsCount += 1;
      else if (item.status === 'approved') approvedItemsCount += 1;
      else if (item.status === 'rejected') rejectedItemsCount += 1;
      else if (item.status === 'skipped_discard') skippedDiscardCount += 1;
      else if (item.status === 'applied') appliedItemsCount += 1;
    }
  }

  return {
    totalPendingProposals,
    byPriority,
    totalBatches: batches.length,
    recommendedBatchesCount: batches.filter((b) => b.recommendedForPreparation).length,
    preparedItemsCount,
    approvedItemsCount,
    rejectedItemsCount,
    skippedDiscardCount,
    appliedItemsCount,
  };
}

function deriveBatchStatus(batch: EditorialBatch): EditorialBatchStatus {
  if (batch.category === 'discard_flagged') {
    const anyApproved = batch.items.some((i) => i.status === 'approved');
    const allApplied = batch.items.length > 0 && batch.items.every((i) => i.status === 'applied');
    if (allApplied) return 'applied';
    return anyApproved ? 'partially_approved' : 'discard_review';
  }
  if (batch.items.length === 0) return 'ready_for_review';
  if (batch.items.every((i) => i.status === 'applied')) return 'applied';
  if (batch.items.every((i) => i.status === 'approved' || i.status === 'applied')) return 'approved';
  if (batch.items.some((i) => i.status === 'approved' || i.status === 'applied')) {
    return 'partially_approved';
  }
  return 'ready_for_review';
}

/**
 * Generates the consolidated Phase 5 batch plan strictly from real read-only project files.
 * ZERO items are marked applied. ZERO published articles are modified.
 */
export function buildConsolidatedBatchPlan(params: {
  registry: EditorialRegistryState;
  linksStore: EditorialLinksStore;
  articles: Article[];
  existingChanges: EditorialLinkChange[];
  baselineHashes: EditorialBatchesStore['baselineHashes'];
  nowIso?: string;
}): EditorialBatchesStore {
  const { registry, linksStore, articles, existingChanges, baselineHashes } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const rules: EditorialLinkRules = linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES;

  const regById = new Map(registry.items.map((item) => [item.id, item]));
  const articleById = new Map(articles.map((art) => [art.id, art]));

  // Live post-pilot counts per article (read-only projection baseline)
  const outgoingCounts = new Map<
    string,
    { articleLinks: number; categoryLinks: number; bookLinks: number; paths: Set<string> }
  >();
  const incomingCounts = new Map<string, number>();

  for (const art of articles) {
    if (art.status !== 'published') continue;
    incomingCounts.set(art.id, 0);
  }
  for (const art of articles) {
    if (art.status !== 'published') continue;
    const c = countLinksByType(art.content);
    outgoingCounts.set(art.id, c);
    for (const p of c.paths) {
      if (p.startsWith('/artigos/')) {
        const slug = p.replace('/artigos/', '');
        const tgt = articles.find((a) => a.slug === slug);
        if (tgt) incomingCounts.set(tgt.id, (incomingCounts.get(tgt.id) || 0) + 1);
      }
    }
  }

  // Locate already-applied pilot change for transparent documentation
  const appliedPilot = existingChanges.find((c) => c.status === 'applied' && !c.fixtureOnly) || null;

  const pending = linksStore.links
    .filter((l) => l.status === 'pending_review')
    .sort((a, b) => (b.relevanceScore ?? -1) - (a.relevanceScore ?? -1) || a.id.localeCompare(b.id));

  // Bucket pending proposals into 4 structured batches
  const bucket1: EditorialLink[] = [];
  const bucket2: EditorialLink[] = [];
  const bucket3: EditorialLink[] = [];
  const bucket4: EditorialLink[] = [];

  for (const link of pending) {
    const cls = classifyPendingProposal(link);
    if (cls.priorityTier === 'discard') {
      bucket4.push(link);
    } else if (cls.priorityTier === 'high' || cls.priorityTier === 'good') {
      if (link.type === 'article_to_article') bucket1.push(link);
      else bucket2.push(link);
    } else {
      bucket3.push(link);
    }
  }

  const buildItem = (
    link: EditorialLink,
    batchId: string,
    indexInBatch: number,
    isDiscardBatch: boolean,
    projectedOut: Map<string, { articleLinks: number; categoryLinks: number; bookLinks: number }>,
    projectedIn: Map<string, number>
  ): EditorialBatchItem => {
    const srcArticle = articleById.get(link.sourceId);
    const tgtItem = regById.get(link.targetId);
    if (!srcArticle || !tgtItem) {
      throw new Error(`Origem ou destino inexistente ao montar lote: ${link.id}`);
    }

    const cls = classifyPendingProposal(link);
    const targetUrl = normalizeRelativePath(tgtItem.canonicalUrl);
    const anchor = selectNaturalAnchorForPair({
      articleHtml: srcArticle.content,
      sourceId: srcArticle.id,
      targetId: tgtItem.id,
      targetTitle: tgtItem.title,
    });
    const built = buildBatchProposedHtml({
      originalHtml: srcArticle.content,
      targetPath: targetUrl,
      anchorText: anchor.anchorText,
      insertionMode: anchor.insertionMode,
    });

    const beforeHash = sha256Hex(built.sanitizedOriginal);
    const afterHash = sha256Hex(built.proposedHtml);

    let editorialRiskFlag = cls.editorialRiskFlag;
    if (!editorialRiskFlag && anchor.anchorIsDisclaimer) {
      editorialRiskFlag =
        'Âncora encontrada apenas em parágrafo de aviso/orientação profissional. Avaliar se é preferível usar paragraph_append ou escolher outro trecho.';
    } else if (!editorialRiskFlag && anchor.insertionMode === 'paragraph_append') {
      editorialRiskFlag =
        'Âncora natural exata ausente no corpo do artigo; exige inserção de parágrafo final contextualizado (paragraph_append).';
    }

    const outBefore = projectedOut.get(srcArticle.id) || {
      articleLinks: 0,
      categoryLinks: 0,
      bookLinks: 0,
    };
    const isArt = link.type === 'article_to_article';
    const isCat = link.type === 'article_to_category';
    const isBook = link.type === 'article_to_book';

    const outAfter = {
      articleLinks: outBefore.articleLinks + (isArt ? 1 : 0),
      categoryLinks: outBefore.categoryLinks + (isCat ? 1 : 0),
      bookLinks: outBefore.bookLinks + (isBook ? 1 : 0),
    };
    const withinLimits =
      outAfter.articleLinks <= rules.maxContextualArticleLinks &&
      outAfter.categoryLinks <= rules.maxContextualCategoryLinks &&
      outAfter.bookLinks <= rules.maxContextualBookLinks;

    const targetIncomingBefore = projectedIn.get(tgtItem.id) || 0;
    const targetIncomingAfter = targetIncomingBefore + (isArt ? 1 : 0);

    // Update running projection ONLY for recommended batches so limits reflect real sequence
    if (!isDiscardBatch) {
      projectedOut.set(srcArticle.id, outAfter);
      if (isArt) projectedIn.set(tgtItem.id, targetIncomingAfter);
    }

    return {
      id: `${batchId}-item-${String(indexInBatch + 1).padStart(2, '0')}`,
      linkId: link.id,
      plannedChangeId: `chg-${link.id}`,
      articleId: srcArticle.id,
      articleTitle: srcArticle.title,
      articleSlug: srcArticle.slug,
      targetId: tgtItem.id,
      targetTitle: tgtItem.title,
      targetUrl,
      linkType: link.type,
      relevanceScore: link.relevanceScore,
      scoreOrigin: link.analysisSource,
      scoreBreakdown: link.scoreBreakdown ?? null,
      priorityTier: cls.priorityTier,
      priorityLabel: cls.priorityLabel,
      justification: link.justification,
      editorialRiskFlag,
      anchorText: anchor.anchorText,
      anchorBlock: anchor.anchorBlock,
      anchorTotalBlocks: anchor.anchorTotalBlocks,
      anchorOccurrences: anchor.anchorOccurrences,
      anchorIsDisclaimer: anchor.anchorIsDisclaimer,
      insertionMode: built.insertionMode,
      excerptOriginal: built.excerptOriginal,
      excerptProposed: built.excerptProposed,
      beforeHash,
      afterHash,
      beforeFileHashes: {
        articlesTs: baselineHashes.articlesTs,
        storeJson: baselineHashes.storeJson,
      },
      limitProjection: {
        articleLinksBefore: outBefore.articleLinks,
        articleLinksAfter: outAfter.articleLinks,
        maxArticleLinks: rules.maxContextualArticleLinks,
        categoryLinksBefore: outBefore.categoryLinks,
        categoryLinksAfter: outAfter.categoryLinks,
        maxCategoryLinks: rules.maxContextualCategoryLinks,
        bookLinksBefore: outBefore.bookLinks,
        bookLinksAfter: outAfter.bookLinks,
        maxBookLinks: rules.maxContextualBookLinks,
        withinLimits,
      },
      targetIncomingBefore,
      targetIncomingAfter,
      status: isDiscardBatch ? 'skipped_discard' : 'pending_review',
      decisionNotes: '',
    };
  };

  // Clone baseline projections
  const projectedOut = new Map<string, { articleLinks: number; categoryLinks: number; bookLinks: number }>();
  for (const [k, v] of outgoingCounts.entries()) {
    projectedOut.set(k, {
      articleLinks: v.articleLinks,
      categoryLinks: v.categoryLinks,
      bookLinks: v.bookLinks,
    });
  }
  const projectedIn = new Map<string, number>(incomingCounts);

  const makeBatch = (meta: {
    id: string;
    order: number;
    title: string;
    description: string;
    category: EditorialBatchCategory;
    requiresHumanReview: boolean;
    recommendedForPreparation: boolean;
    executionOrderNote: string;
    risks: string[];
    dependencies: string[];
    links: EditorialLink[];
  }): EditorialBatch => {
    const isDiscard = meta.category === 'discard_flagged';
    const items = meta.links.map((l, idx) =>
      buildItem(l, meta.id, idx, isDiscard, projectedOut, projectedIn)
    );
    const articlesInvolved = Array.from(
      new Set(
        items.flatMap((i) =>
          i.linkType === 'article_to_article' ? [i.articleId, i.targetId] : [i.articleId]
        )
      )
    );
    return {
      id: meta.id,
      order: meta.order,
      title: meta.title,
      description: meta.description,
      category: meta.category,
      status: isDiscard ? 'discard_review' : 'ready_for_review',
      requiresHumanReview: meta.requiresHumanReview,
      recommendedForPreparation: meta.recommendedForPreparation,
      executionOrderNote: meta.executionOrderNote,
      articlesInvolved,
      risks: meta.risks,
      dependencies: meta.dependencies,
      items,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  };

  const batch1 = makeBatch({
    id: 'batch-p5-01-prioridade-boa-artigos',
    order: 1,
    title: 'Lote 1 — Prioridade Boa: Artigos (0 entradas)',
    description:
      'Conecta diretamente os três artigos que ainda não possuem links contextuais de entrada (art-talentos-habilidades, art-higiene-do-sono e art-cinco-pilares-equilibrio), mantendo máxima coerência temática.',
    category: 'priority_articles',
    requiresHumanReview: true,
    recommendedForPreparation: true,
    executionOrderNote: 'Ordem recomendada: 1º lote a revisar e aprovar após autorização.',
    risks: [
      'art-autoconhecimento-escolhas → art-talentos-habilidades usa paragraph_append por ausência de âncora natural exata.',
      'Nenhum artigo ultrapassa o limite de 4 links contextuais Artigo → Artigo.',
    ],
    dependencies: [
      'Manter intacto o link piloto já aplicado em art-cinco-pilares-equilibrio → book-bem-estar.',
      'Revalidar hashes SHA-256 antes de qualquer futura aplicação.',
    ],
    links: bucket1,
  });

  const batch2 = makeBatch({
    id: 'batch-p5-02-prioridade-boa-livros',
    order: 2,
    title: 'Lote 2 — Prioridade Boa: Livros (máx. 1 por artigo)',
    description:
      'Distribui links contextuais para livros respeitando estritamente o limite de 1 link de livro por artigo. Não interfere no livro já aplicado em art-cinco-pilares-equilibrio.',
    category: 'priority_books',
    requiresHumanReview: true,
    recommendedForPreparation: true,
    executionOrderNote: 'Ordem recomendada: 2º lote a revisar após Lote 1 (verificar avisos de âncora).',
    risks: [
      'art-pensamentos-negativos → book-ansiedade e art-prato-equilibrado → book-emagreca têm ocorrência da âncora em parágrafo de aviso profissional — revisar se prefere paragraph_append.',
      'art-autoconhecimento-escolhas → book-ansiedade não possui "ansiedade" literalmente no corpo (uses paragraph_append).',
    ],
    dependencies: [
      'Depende da atualização sequencial de hashes após eventual execução do Lote 1.',
    ],
    links: bucket2,
  });

  const batch3 = makeBatch({
    id: 'batch-p5-03-revisao-editorial',
    order: 3,
    title: 'Lote 3 — Revisão Editorial (Pontuação 50–69)',
    description:
      'Relações coerentes com pontuação intermediária (54–69) que exigem leitura humana cuidadosa para evitar links redundantes ou concentração excessiva no mesmo artigo.',
    category: 'review_candidates',
    requiresHumanReview: true,
    recommendedForPreparation: false,
    executionOrderNote: 'Ordem recomendada: 3º lote, opcional e seletivo (escolher apenas os links com valor real ao leitor).',
    risks: [
      'Vários itens utilizam paragraph_append quando a âncora natural não existe literalmente no texto.',
      'Aplicar todos de uma vez pode concentrar links em art-habitos-constantes e art-cinco-pilares-equilibrio (verificar projeção de limites).',
    ],
    dependencies: [
      'Executar somente após decisão final sobre os Lotes 1 e 2 e nova verificação de hashes.',
    ],
    links: bucket3,
  });

  const batch4 = makeBatch({
    id: 'batch-p5-04-descarte-ou-justificativa',
    order: 4,
    title: 'Lote 4 — Descarte ou Exigência de Justificativa Humana',
    description:
      'Agrupa propostas com justificativa automática vazia ("[Regra local] ") ou sobreposição lexical fraca entre temas distantes. Não recomendadas para preparação ou aplicação automática.',
    category: 'discard_flagged',
    requiresHumanReview: true,
    recommendedForPreparation: false,
    executionOrderNote: 'Não executar automaticamente. Revisar apenas para rejeição formal ou reescrita editorial manual.',
    risks: [
      '4 itens possuem justificativa local vazia ("[Regra local] ").',
      '2 itens representam correspondências lexicais artificiais com livros fora do tema principal.',
    ],
    dependencies: [
      'Nenhuma dependência técnica — mantido separado para preservar a qualidade editorial.',
    ],
    links: bucket4,
  });

  const batches = [batch1, batch2, batch3, batch4];
  const history: EditorialBatchHistoryEvent[] = [
    {
      id: `batch-hist-init-${Date.now()}`,
      action: 'batch_plan_generated',
      batchId: 'all',
      note: `Plano consolidado da Fase 5 gerado com ${pending.length} propostas pendentes organizadas em 4 lotes (somente preparação e revisão; zero alterações aplicadas em artigos publicados).`,
      actor: 'local_script',
      createdAt: nowIso,
    },
  ];

  return {
    schemaVersion: EDITORIAL_BATCHES_SCHEMA_VERSION,
    baselineHashes,
    appliedPilotReference: appliedPilot
      ? {
          changeId: appliedPilot.id,
          linkId: appliedPilot.linkId,
          articleId: appliedPilot.articleId,
          targetId: appliedPilot.targetId,
          targetUrl: appliedPilot.targetUrl,
          note: 'Piloto aplicado na Fase 4 e preservado intacto. Observação: data/editorial-links.json ainda exibe status "approved" para esta relação.',
        }
      : null,
    summary: computeSummary(batches),
    batches,
    history,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Records a human editorial decision for one or more selected items inside a batch.
 * ALWAYS creates an individual audit event per affected item so per-link traceability
 * is never lost even during consolidated batch approval.
 */
export function applyBatchSelectionDecision(params: {
  store: EditorialBatchesStore;
  batchId: string;
  itemIds: string[];
  decision: 'approved' | 'rejected' | 'pending_review';
  notes?: string;
  nowIso?: string;
}): {
  store: EditorialBatchesStore;
  updatedBatch: EditorialBatch;
  updatedItems: EditorialBatchItem[];
} {
  const { store, batchId, itemIds, decision, notes } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 600) : '';

  const batchIdx = store.batches.findIndex((b) => b.id === batchId);
  if (batchIdx === -1) {
    throw new Error(`Lote editorial não encontrado: ${batchId}.`);
  }

  const uniqueIds = Array.from(new Set(itemIds.filter((id) => typeof id === 'string' && id.trim())));
  if (uniqueIds.length === 0) {
    throw new Error('Selecione ao menos um item do lote para registrar a decisão.');
  }

  const targetBatch = store.batches[batchIdx];
  const updatedItems: EditorialBatchItem[] = [];
  const newEvents: EditorialBatchHistoryEvent[] = [];

  const nextItems = targetBatch.items.map((item, idx) => {
    if (!uniqueIds.includes(item.id)) return item;
    if (item.status === 'applied') {
      throw new Error(
        `O item "${item.id}" (${item.linkId}) já foi aplicado e não pode ser alterado por revisão de lote.`
      );
    }
    if (decision === 'approved' && item.priorityTier === 'discard' && !cleanNotes) {
      throw new Error(
        `O item "${item.id}" está sinalizado para descarte/justificativa insuficiente. Informe uma justificativa editorial manual obrigatória antes de aprovar.`
      );
    }

    const updated: EditorialBatchItem = {
      ...item,
      status: decision,
      decisionNotes: cleanNotes || item.decisionNotes,
      reviewedAt: nowIso,
    };
    updatedItems.push(updated);

    const action: EditorialBatchHistoryAction =
      decision === 'approved'
        ? 'item_approved'
        : decision === 'rejected'
          ? 'item_rejected'
          : 'item_reset_to_review';

    newEvents.push({
      id: `batch-hist-${decision}-${Date.now()}-${store.history.length + idx + 1}`,
      action,
      batchId: targetBatch.id,
      itemId: updated.id,
      linkId: updated.linkId,
      articleId: updated.articleId,
      previousStatus: item.status,
      nextStatus: decision,
      note:
        cleanNotes ||
        `Decisão individual registrada via lote (${uniqueIds.length} item(ns) selecionado(s)): ${item.status} → ${decision}.`,
      actor: 'human_admin',
      createdAt: nowIso,
    });

    return updated;
  });

  if (updatedItems.length === 0) {
    throw new Error('Nenhum dos itens selecionados pertence ao lote informado.');
  }

  const updatedBatch: EditorialBatch = {
    ...targetBatch,
    items: nextItems,
    updatedAt: nowIso,
  };
  updatedBatch.status = deriveBatchStatus(updatedBatch);

  const nextBatches = [...store.batches];
  nextBatches[batchIdx] = updatedBatch;

  return {
    store: {
      ...store,
      batches: nextBatches,
      summary: computeSummary(nextBatches),
      history: [...newEvents.reverse(), ...store.history],
      updatedAt: nowIso,
    },
    updatedBatch,
    updatedItems,
  };
}

/**
 * Validates structural integrity, SHA-256 format, canonical URLs, no legal targets,
 * no duplicates across priority batches, and editorial limit projections.
 */
export function validateEditorialBatchesStore(
  store: unknown,
  registry: EditorialRegistryState
): ValidationOutcome {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!store || typeof store !== 'object' || Array.isArray(store)) {
    return { valid: false, errors: ['data/editorial-batches.json deve ser um objeto JSON válido.'], warnings };
  }

  const s = store as Partial<EditorialBatchesStore>;
  if (s.schemaVersion !== EDITORIAL_BATCHES_SCHEMA_VERSION) {
    errors.push(`schemaVersion inválido em data/editorial-batches.json (esperado ${EDITORIAL_BATCHES_SCHEMA_VERSION}).`);
  }
  if (!Array.isArray(s.batches)) {
    return { valid: false, errors: [...errors, 'Campo "batches" deve ser um array.'], warnings };
  }
  if (!Array.isArray(s.history)) {
    return { valid: false, errors: [...errors, 'Campo "history" deve ser um array.'], warnings };
  }

  const registryById = new Map(registry.items.map((item) => [item.id, item]));
  const sha256Regex = /^[a-f0-9]{64}$/;
  const seenBatchIds = new Set<string>();
  const seenItemIds = new Set<string>();
  const seenLinkIds = new Set<string>();

  for (const batch of s.batches) {
    if (!batch || typeof batch.id !== 'string' || !batch.id.trim()) {
      errors.push('Lote sem identificador "id".');
      continue;
    }
    if (seenBatchIds.has(batch.id)) errors.push(`ID de lote duplicado: "${batch.id}".`);
    seenBatchIds.add(batch.id);

    if (!VALID_BATCH_STATUSES.includes(batch.status)) {
      errors.push(`Lote "${batch.id}" possui status inválido: "${String(batch.status)}".`);
    }
    if (!Array.isArray(batch.items)) {
      errors.push(`Lote "${batch.id}" deve conter array "items".`);
      continue;
    }

    for (const item of batch.items) {
      const label = item?.id || '(sem id)';
      if (!item || typeof item.id !== 'string' || !item.id.trim()) {
        errors.push(`Item sem id no lote "${batch.id}".`);
        continue;
      }
      if (seenItemIds.has(item.id)) errors.push(`ID de item duplicado: "${item.id}".`);
      seenItemIds.add(item.id);

      if (seenLinkIds.has(item.linkId)) {
        errors.push(`Proposta "${item.linkId}" aparece duplicada em múltiplos itens/lotes.`);
      }
      seenLinkIds.add(item.linkId);

      if (!VALID_PRIORITY_TIERS.includes(item.priorityTier)) {
        errors.push(`Item "${label}" possui priorityTier inválido.`);
      }
      if (!VALID_BATCH_ITEM_STATUSES.includes(item.status)) {
        errors.push(`Item "${label}" possui status inválido: "${String(item.status)}".`);
      }
      if (!VALID_LINK_TYPES.includes(item.linkType)) {
        errors.push(`Item "${label}" possui linkType inválido.`);
      }
      if (batch.category !== 'discard_flagged' && item.priorityTier === 'discard') {
        errors.push(`Item descartável "${label}" não pode estar dentro de um lote não-descarte ("${batch.id}").`);
      }

      const src = registryById.get(item.articleId);
      const tgt = registryById.get(item.targetId);
      if (!src || src.type !== 'article') {
        errors.push(`Item "${label}" referencia artigo de origem inexistente: "${item.articleId}".`);
      }
      if (!tgt) {
        errors.push(`Item "${label}" referencia destino inexistente: "${item.targetId}".`);
      } else if (tgt.type === 'page' && tgt.eligibleForInternalLinking === false) {
        errors.push(`Item "${label}" aponta para página legal não elegível ("${tgt.id}").`);
      } else {
        const expectedPath = normalizeRelativePath(tgt.canonicalUrl);
        if (item.targetUrl !== expectedPath) {
          errors.push(`Item "${label}" possui URL divergente (${item.targetUrl} != ${expectedPath}).`);
        }
      }

      if (!sha256Regex.test(item.beforeHash)) {
        errors.push(`Item "${label}" possui beforeHash SHA-256 inválido.`);
      }
      if (!sha256Regex.test(item.afterHash)) {
        errors.push(`Item "${label}" possui afterHash SHA-256 inválido.`);
      }
      if (item.beforeHash === item.afterHash) {
        errors.push(`Item "${label}" não produz mudança efetiva (beforeHash === afterHash).`);
      }
      if (
        !item.beforeFileHashes ||
        !sha256Regex.test(item.beforeFileHashes.articlesTs) ||
        !sha256Regex.test(item.beforeFileHashes.storeJson)
      ) {
        errors.push(`Item "${label}" possui beforeFileHashes inválido.`);
      }
      if (!item.limitProjection.withinLimits) {
        warnings.push(
          `Item "${label}" (${item.articleId} → ${item.targetId}) projeta ultrapassar o limite editorial se todos os lotes anteriores forem aplicados.`
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
