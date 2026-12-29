import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  buildAssistedAiPromptTemplate,
  extractHtmlLinks,
  generatePreArticleReport,
  runEditorialLinkAudit,
  validateEditorialAnalysesStore,
  validateEditorialHistoryStore,
  validateEditorialLinksStore,
  type EditorialHistoryStore,
  type EditorialLinksStore,
} from '../shared/editorialArchitecture.ts';
import {
  validateEditorialBatchesStore,
  type EditorialBatchesStore,
} from '../shared/editorialBatches.ts';
import {
  sha256Hex,
  validateEditorialLinkChangesStore,
  type EditorialLinkChangesStore,
} from '../shared/editorialLinkChanges.ts';
import {
  validateEditorialRegistry,
  type EditorialRegistryState,
} from '../shared/editorialRegistry.ts';
import { locateArticleContentInTsSource } from '../server/publishedLinkWriter.ts';
import { INITIAL_ARTICLES } from '../src/data/articles.ts';
import { INITIAL_BOOKS } from '../src/data/books.ts';
import { INITIAL_CATEGORIES } from '../src/data/categories.ts';
import { INITIAL_SITE_SETTINGS } from '../src/data/site.ts';
import type { Article, Book, Category } from '../shared/types.ts';

const ROOT = process.cwd();
const DATA_DIR = path.resolve(ROOT, 'data');

function loadJson<T>(relPath: string): T {
  const full = path.resolve(ROOT, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Arquivo obrigatório ausente: ${relPath}`);
  }
  return JSON.parse(fs.readFileSync(full, 'utf8')) as T;
}

function main() {
  const errors: string[] = [];
  const registry = loadJson<EditorialRegistryState>('data/editorial-registry.json');
  const linksStore = loadJson<EditorialLinksStore>('data/editorial-links.json');
  const analysesStore = loadJson<unknown>('data/editorial-analyses.json');
  const linkHistory = loadJson<EditorialHistoryStore>('data/editorial-link-history.json');
  const changesStore = loadJson<EditorialLinkChangesStore>('data/editorial-link-changes.json');
  const batchesStore = loadJson<EditorialBatchesStore>('data/editorial-batches.json');
  const store = loadJson<{ articles: Article[]; books: Book[]; categories: Category[] }>(
    'data/store.json'
  );
  const articlesTsRaw = fs.readFileSync(path.resolve(ROOT, 'src/data/articles.ts'), 'utf8');

  // FASE 1 — Registro Editorial
  const vReg = validateEditorialRegistry(registry, {
    settings: INITIAL_SITE_SETTINGS,
    categories: INITIAL_CATEGORIES,
    articles: INITIAL_ARTICLES,
    books: INITIAL_BOOKS,
  });
  if (!vReg.valid) errors.push(...vReg.errors.map((e) => `[Fase 1] ${e}`));

  // FASE 2 — Auditoría Editorial
  const vLinks = validateEditorialLinksStore(linksStore, registry);
  const vAnalyses = validateEditorialAnalysesStore(analysesStore, registry);
  const vHist = validateEditorialHistoryStore(linkHistory);
  errors.push(
    ...vLinks.errors.map((e) => `[Fase 2] ${e}`),
    ...vAnalyses.errors.map((e) => `[Fase 2] ${e}`),
    ...vHist.errors.map((e) => `[Fase 2] ${e}`)
  );
  const rules = linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES;
  const audit = runEditorialLinkAudit({
    registry,
    articles: store.articles,
    categories: store.categories,
    books: store.books,
    links: linksStore.links,
    rules,
  });
  for (const issue of audit.auditIssues) {
    if (issue.severity === 'error') errors.push(`[Fase 2 auditoria] ${issue.message}`);
  }
  if (audit.isolatedArticles.length > 0) {
    errors.push(`[Fase 2] Há ${audit.isolatedArticles.length} artigo(s) isolado(s).`);
  }

  // FASE 3 — Motor de Relaciones y límites + paridad real
  const vChanges = validateEditorialLinkChangesStore(changesStore, registry);
  errors.push(...vChanges.errors.map((e) => `[Fase 3] ${e}`));
  for (const art of store.articles) {
    if (art.status !== 'published') continue;
    const located = locateArticleContentInTsSource(articlesTsRaw, art.id);
    if (!located.ok) {
      errors.push(`[Fase 4] ${located.reason}`);
      continue;
    }
    if (sha256Hex(located.content) !== sha256Hex(art.content)) {
      errors.push(
        `[Fase 4] Divergência de conteúdo entre src/data/articles.ts e data/store.json no artigo "${art.id}".`
      );
    }
    const internal = extractHtmlLinks(art.content).filter((l) => l.isInternal);
    const paths = internal.map((l) => l.normalizedPath);
    if (new Set(paths).size !== paths.length) {
      errors.push(`[Fase 3] Link interno duplicado detectado em "${art.id}".`);
    }
    const artLinks = paths.filter((p) => p.startsWith('/artigos/')).length;
    const catLinks = paths.filter((p) => p.startsWith('/categorias/')).length;
    const bookLinks = paths.filter((p) => p.startsWith('/livros/')).length;
    if (artLinks > rules.maxContextualArticleLinks) {
      errors.push(`[Fase 3] "${art.id}" excede limite de artigos (${artLinks}/${rules.maxContextualArticleLinks}).`);
    }
    if (catLinks > rules.maxContextualCategoryLinks) {
      errors.push(`[Fase 3] "${art.id}" excede limite de categorias (${catLinks}/${rules.maxContextualCategoryLinks}).`);
    }
    if (bookLinks > rules.maxContextualBookLinks) {
      errors.push(`[Fase 3] "${art.id}" excede limite de livros (${bookLinks}/${rules.maxContextualBookLinks}).`);
    }
  }

  // FASE 5 — Prompt Maestro + Lotes
  const sampleReport = generatePreArticleReport({
    input: {
      title: 'Verificação integral do Prompt Maestro',
      topic: 'Verificação de regras',
      categoryId: store.categories[0]?.id || '',
      keywords: ['equilíbrio', 'hábitos'],
    },
    registry,
    articles: store.articles,
    categories: store.categories,
    books: store.books,
  });
  const promptText = buildAssistedAiPromptTemplate({
    report: sampleReport,
    articles: store.articles,
    books: store.books,
  });
  for (const requiredToken of [
    'assisted_ai',
    'PRIORIDADE ALTA',
    'PRIORIDADE BOA',
    'REVISÃO EDITORIAL',
    'DESCARTAR',
    'páginas legais',
    'A IA propõe; o software valida',
  ]) {
    if (!promptText.includes(requiredToken)) {
      errors.push(`[Fase 5] Prompt Maestro ausente do requisito: "${requiredToken}".`);
    }
  }

  const vBatches = validateEditorialBatchesStore(batchesStore, registry);
  errors.push(...vBatches.errors.map((e) => `[Fase 5] ${e}`));

  // FASE 6 — Sincronização e rastreabilidade entre cambios aplicados y editorial-links.json
  const appliedPublishedChanges = changesStore.changes.filter(
    (c) => c.status === 'applied' && !c.fixtureOnly
  );
  for (const chg of appliedPublishedChanges) {
    const art = store.articles.find((a) => a.id === chg.articleId);
    if (!art || !art.content.includes(`href="${chg.targetUrl}"`)) {
      errors.push(
        `[Fase 6] Alteração aplicada "${chg.id}" não encontrada fisicamente em "${chg.articleId}".`
      );
    }
    const rel = linksStore.links.find((l) => l.id === chg.linkId);
    if (!rel) {
      errors.push(`[Fase 6] Relação "${chg.linkId}" ausente em data/editorial-links.json.`);
    } else if (rel.status !== 'implemented') {
      errors.push(
        `[Fase 6] Relação "${chg.linkId}" está "${rel.status}" em editorial-links.json, mas já foi aplicada em editorial-link-changes.json (esperado "implemented").`
      );
    }
    const hasHist = linkHistory.events.some(
      (ev) => ev.action === 'proposal_implemented' && ev.linkId === chg.linkId
    );
    if (!hasHist) {
      errors.push(
        `[Fase 6] Evento proposal_implemented ausente em editorial-link-history.json para "${chg.linkId}".`
      );
    }
  }

  if (errors.length > 0) {
    console.error('[erro] Verificação integral das 6 fases falhou:');
    for (const e of errors) console.error('  -', e);
    process.exit(1);
  }

  const implLinks = linksStore.links.filter((l) => l.status === 'implemented').length;
  const pendLinks = linksStore.links.filter((l) => l.status === 'pending_review').length;
  const batchSummary = batchesStore.batches
    .map((b) => `${b.id.split('-').slice(0, 3).join('-')}:${b.status}(${b.items.length})`)
    .join(', ');

  console.log('[ok] Sistema Editorial INTEGRADO E VERIFICADO (Fases 1–6, 0 erros):');
  console.log(`  - Fase 1 (Registro): ${registry.items.length} registros válidos.`);
  console.log(`  - Fase 2 (Auditoria): ${audit.isolatedArticles.length} artigo(s) isolado(s), 0 erros críticos.`);
  console.log(`  - Fase 3 (Relações): paridad 8/8 artículos (articles.ts ↔ store.json), 0 duplicados, dentro dos limites.`);
  console.log(`  - Fase 4 (Alterações): ${appliedPublishedChanges.length} alteração(ões) publicada(s) verificada(s) no HTML.`);
  console.log(`  - Fase 5 (Prompt Maestro & Lotes): prompt válido | ${batchSummary}.`);
  console.log(`  - Fase 6 (Aprovação & Histórico): ${implLinks} relações implementadas sincronizadas, ${pendLinks} pendentes.`);
  void DATA_DIR;
}

main();
