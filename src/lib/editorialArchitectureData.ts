import rawAnalyses from '../../data/editorial-analyses.json';
import rawHistory from '../../data/editorial-link-history.json';
import rawLinks from '../../data/editorial-links.json';
import rawRegistry from '../../data/editorial-registry.json';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  buildAssistedAiPromptTemplate,
  generatePreArticleReport,
  runEditorialLinkAudit,
  validateEditorialAnalysesStore,
  validateEditorialHistoryStore,
  validateEditorialLinksStore,
  type EditorialAnalysesStore,
  type EditorialHistoryStore,
  type EditorialLinksStore,
  type LinkAuditReport,
  type PreArticleReportInput,
  type PreArticleReportResult,
} from '../../shared/editorialArchitecture.ts';
import type { EditorialRegistryState } from '../../shared/editorialRegistry.ts';
import { INITIAL_ARTICLES } from '../data/articles.ts';
import { INITIAL_BOOKS } from '../data/books.ts';
import { INITIAL_CATEGORIES } from '../data/categories.ts';

export interface EditorialArchitecturePayload {
  linksStore: EditorialLinksStore;
  analysesStore: EditorialAnalysesStore;
  historyStore: EditorialHistoryStore;
  audit: LinkAuditReport;
  validation: {
    valid: boolean;
    errors: string[];
    warnings: string[];
  };
  registry: EditorialRegistryState;
  sourceFiles: {
    links: string;
    analyses: string;
    history: string;
  };
}

const typedRegistry = rawRegistry as unknown as EditorialRegistryState;
const typedLinks = rawLinks as unknown as EditorialLinksStore;
const typedAnalyses = rawAnalyses as unknown as EditorialAnalysesStore;
const typedHistory = rawHistory as unknown as EditorialHistoryStore;

/**
 * Strictly read-only loader for Git-versioned Phase 2 editorial architecture JSON files.
 * Imported only by the lazy AdminPage chunk so public bundle bytes remain zero-overhead.
 */
export function getStaticEditorialArchitectureSnapshot(): EditorialArchitecturePayload {
  const vLinks = validateEditorialLinksStore(typedLinks, typedRegistry);
  const vAnalyses = validateEditorialAnalysesStore(typedAnalyses, typedRegistry);
  const vHistory = validateEditorialHistoryStore(typedHistory);

  const audit = runEditorialLinkAudit({
    registry: typedRegistry,
    articles: INITIAL_ARTICLES,
    categories: INITIAL_CATEGORIES,
    books: INITIAL_BOOKS,
    links: Array.isArray(typedLinks.links) ? typedLinks.links : [],
    rules: typedLinks.rules || DEFAULT_EDITORIAL_LINK_RULES,
    nowIso: typedLinks.lastAuditAt || undefined,
  });

  const errors = [...vLinks.errors, ...vAnalyses.errors, ...vHistory.errors];
  const warnings = [...vLinks.warnings, ...vAnalyses.warnings, ...vHistory.warnings];

  return {
    linksStore: typedLinks,
    analysesStore: typedAnalyses,
    historyStore: typedHistory,
    audit,
    validation: {
      valid: errors.length === 0,
      errors,
      warnings,
    },
    registry: typedRegistry,
    sourceFiles: {
      links: 'data/editorial-links.json',
      analyses: 'data/editorial-analyses.json',
      history: 'data/editorial-link-history.json',
    },
  };
}

/**
 * Runs the deterministic pre-article report purely in memory (zero network/API calls,
 * zero disk writes) so it works identically in static Vercel read-only mode.
 */
export function computeStaticPreArticleReport(input: PreArticleReportInput): {
  report: PreArticleReportResult;
  aiPrompt: string;
} {
  const report = generatePreArticleReport({
    input,
    registry: typedRegistry,
    articles: INITIAL_ARTICLES,
    categories: INITIAL_CATEGORIES,
    books: INITIAL_BOOKS,
  });
  const aiPrompt = buildAssistedAiPromptTemplate({
    report,
    articles: INITIAL_ARTICLES,
    books: INITIAL_BOOKS,
  });
  return { report, aiPrompt };
}
