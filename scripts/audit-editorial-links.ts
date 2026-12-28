import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
  extractImplementedLinksFromArticles,
  generateDeterministicLinkProposals,
  runEditorialLinkAudit,
  validateEditorialAnalysesStore,
  validateEditorialHistoryStore,
  validateEditorialLinksStore,
  type EditorialAnalysesStore,
  type EditorialAnalysis,
  type EditorialHistoryEvent,
  type EditorialHistoryStore,
  type EditorialLink,
  type EditorialLinksStore,
} from '../shared/editorialArchitecture.ts';
import type { EditorialRegistryState } from '../shared/editorialRegistry.ts';
import { INITIAL_ARTICLES } from '../src/data/articles.ts';
import { INITIAL_BOOKS } from '../src/data/books.ts';
import { INITIAL_CATEGORIES } from '../src/data/categories.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const REGISTRY_PATH = path.resolve(DATA_DIR, 'editorial-registry.json');
const LINKS_PATH = path.resolve(DATA_DIR, 'editorial-links.json');
const ANALYSES_PATH = path.resolve(DATA_DIR, 'editorial-analyses.json');
const HISTORY_PATH = path.resolve(DATA_DIR, 'editorial-link-history.json');

const isDryRun = process.argv.includes('--dry-run');
const isForce = process.argv.includes('--force');

function readJsonIfExists<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, filePath);
}

function stablePairKey(link: Pick<EditorialLink, 'sourceId' | 'targetId' | 'type'>): string {
  return `${link.sourceId}|${link.targetId}|${link.type}`;
}

function main(): void {
  if (!fs.existsSync(REGISTRY_PATH)) {
    console.error(
      '[erro] data/editorial-registry.json não encontrado. Execute "npm run registry:sync" primeiro.'
    );
    process.exit(1);
  }

  let registry: EditorialRegistryState;
  try {
    registry = readJsonIfExists<EditorialRegistryState>(REGISTRY_PATH)!;
  } catch (err) {
    console.error(
      `[erro] Falha ao ler data/editorial-registry.json: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }

  let existingLinksStore: EditorialLinksStore | null = null;
  let existingAnalysesStore: EditorialAnalysesStore | null = null;
  let existingHistoryStore: EditorialHistoryStore | null = null;

  try {
    existingLinksStore = readJsonIfExists<EditorialLinksStore>(LINKS_PATH);
    existingAnalysesStore = readJsonIfExists<EditorialAnalysesStore>(ANALYSES_PATH);
    existingHistoryStore = readJsonIfExists<EditorialHistoryStore>(HISTORY_PATH);
  } catch (err) {
    console.error(
      `[erro] Falha ao ler arquivos existentes de arquitetura editorial: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }

  const nowIso = new Date().toISOString();
  const rules = existingLinksStore?.rules ?? DEFAULT_EDITORIAL_LINK_RULES;
  const previousLinks = existingLinksStore?.links ?? [];

  // 1. Extract real implemented contextual links from article bodies
  const extractedImplemented = extractImplementedLinksFromArticles({
    articles: INITIAL_ARTICLES,
    categories: INITIAL_CATEGORIES,
    books: INITIAL_BOOKS,
    registry,
    nowIso,
  });

  // 2. Merge existing links without overwriting human decisions/notes
  const mergedMap = new Map<string, EditorialLink>();
  for (const prev of previousLinks) {
    mergedMap.set(stablePairKey(prev), prev);
  }

  let newlyImplementedCount = 0;
  let updatedImplementedCount = 0;
  const newEvents: EditorialHistoryEvent[] = [];

  for (const impl of extractedImplemented) {
    const key = stablePairKey(impl);
    const prev = mergedMap.get(key);
    if (!prev) {
      mergedMap.set(key, impl);
      newlyImplementedCount += 1;
      newEvents.push({
        id: `hist-impl-${impl.id}-${newEvents.length + 1}`,
        action: 'proposal_implemented',
        linkId: impl.id,
        contentId: impl.sourceId,
        nextStatus: 'implemented',
        note: `Link contextual real detectado no corpo publicado (${impl.sourceId} → ${impl.targetId}).`,
        actor: 'local_script',
        createdAt: nowIso,
      });
    } else if (prev.status !== 'implemented') {
      mergedMap.set(key, {
        ...prev,
        anchorText: impl.anchorText || prev.anchorText,
        location: impl.location,
        status: 'implemented',
        updatedAt: nowIso,
        implementedAt: prev.implementedAt || nowIso,
      });
      newlyImplementedCount += 1;
      newEvents.push({
        id: `hist-prom-${prev.id}-${newEvents.length + 1}`,
        action: 'proposal_implemented',
        linkId: prev.id,
        contentId: prev.sourceId,
        previousStatus: prev.status,
        nextStatus: 'implemented',
        note: 'Relação anteriormente registrada passou a constar no HTML publicado.',
        actor: 'local_script',
        createdAt: nowIso,
      });
    } else if (prev.anchorText !== impl.anchorText) {
      mergedMap.set(key, {
        ...prev,
        anchorText: impl.anchorText,
        updatedAt: nowIso,
      });
      updatedImplementedCount += 1;
    }
  }

  const afterImplementedLinks = Array.from(mergedMap.values());

  // 3. Generate deterministic local-rule proposals ONLY for pairs not yet tracked
  const newProposals = generateDeterministicLinkProposals({
    articles: INITIAL_ARTICLES,
    categories: INITIAL_CATEGORIES,
    books: INITIAL_BOOKS,
    registry,
    existingLinks: afterImplementedLinks,
    rules,
    nowIso,
  });

  const mergedLinks: EditorialLink[] = [...afterImplementedLinks, ...newProposals].sort((a, b) => {
    const rank = (status: EditorialLink['status']) =>
      status === 'implemented'
        ? 0
        : status === 'approved'
          ? 1
          : status === 'pending_review' || status === 'proposed'
            ? 2
            : status === 'deferred'
              ? 3
              : 4;
    const dr = rank(a.status) - rank(b.status);
    if (dr !== 0) return dr;
    const sa = a.relevanceScore ?? -1;
    const sb = b.relevanceScore ?? -1;
    if (sa !== sb) return sb - sa;
    return a.id.localeCompare(b.id);
  });

  // 4. Run factual audit over real articles + merged links
  const audit = runEditorialLinkAudit({
    registry,
    articles: INITIAL_ARTICLES,
    categories: INITIAL_CATEGORIES,
    books: INITIAL_BOOKS,
    links: mergedLinks,
    rules,
    nowIso,
  });

  const nextSummary = {
    errors: audit.countsBySeverity.error,
    warnings: audit.countsBySeverity.warning,
    opportunities: audit.countsBySeverity.opportunity,
    isolatedArticles: audit.isolatedArticles.length,
    missingIncomingLinks: audit.missingIncomingLinks.length,
    missingOutgoingLinks: audit.missingOutgoingLinks.length,
    implementedLinks: mergedLinks.filter((l) => l.status === 'implemented').length,
    pendingProposals: mergedLinks.filter(
      (l) => l.status === 'proposed' || l.status === 'pending_review'
    ).length,
  };

  const summaryChanged =
    !existingLinksStore?.lastAuditSummary ||
    JSON.stringify(existingLinksStore.lastAuditSummary) !== JSON.stringify(nextSummary);

  const hasStructuralChanges =
    !existingLinksStore ||
    !existingAnalysesStore ||
    !existingHistoryStore ||
    existingLinksStore.schemaVersion !== EDITORIAL_ARCHITECTURE_SCHEMA_VERSION ||
    newlyImplementedCount > 0 ||
    updatedImplementedCount > 0 ||
    newProposals.length > 0 ||
    summaryChanged;

  const nextLinksStore: EditorialLinksStore = {
    schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
    rules,
    links: mergedLinks,
    lastAuditAt: hasStructuralChanges || isForce ? nowIso : existingLinksStore?.lastAuditAt ?? nowIso,
    lastAuditSummary: nextSummary,
  };

  // 5. Maintain factual cluster gap analysis in editorial-analyses.json
  const existingAnalyses = existingAnalysesStore?.analyses ?? [];
  const otherAnalyses = existingAnalyses.filter((a) => a.id !== 'analysis-cluster-gap-current');
  const prevClusterAnalysis = existingAnalyses.find(
    (a) => a.id === 'analysis-cluster-gap-current'
  );

  const articleTitleById = new Map(INITIAL_ARTICLES.map((a) => [a.id, a.title]));
  const recommendations: string[] = [];
  if (audit.isolatedArticles.length > 0) {
    recommendations.push(
      `Priorizar conexão contextual dos artigos isolados: ${audit.isolatedArticles
        .map((id) => articleTitleById.get(id) || id)
        .join('; ')}.`
    );
  }
  if (audit.missingIncomingLinks.length > 0) {
    recommendations.push(
      `${audit.missingIncomingLinks.length} artigo(s) ainda não recebem links contextuais de entrada.`
    );
  }
  if (audit.missingOutgoingLinks.length > 0) {
    recommendations.push(
      `${audit.missingOutgoingLinks.length} artigo(s) ainda não possuem links contextuais de saída.`
    );
  }
  if (nextSummary.pendingProposals > 0) {
    recommendations.push(
      `Há ${nextSummary.pendingProposals} proposta(s) gerada(s) por regras locais aguardando revisão humana.`
    );
  }

  const relatedContentIds = Array.from(
    new Set([
      ...audit.isolatedArticles,
      ...audit.missingIncomingLinks,
      ...audit.missingOutgoingLinks,
    ])
  ).filter((id) => registry.items.some((i) => i.id === id));

  const clusterAnalysis: EditorialAnalysis = {
    id: 'analysis-cluster-gap-current',
    analysisType: 'cluster_gap',
    contentId: relatedContentIds[0] || INITIAL_ARTICLES[0]?.id || 'site-global',
    relatedContentIds,
    summary: `Auditoria estrutural determinística: ${nextSummary.implementedLinks} link(s) contextual(is) implementado(s), ${audit.isolatedArticles.length} artigo(s) isolado(s), ${audit.missingIncomingLinks.length} sem entrada e ${audit.missingOutgoingLinks.length} sem saída.`,
    recommendations,
    analysisSource: 'local_rules',
    createdAt: prevClusterAnalysis?.createdAt || nowIso,
    updatedAt: hasStructuralChanges || isForce ? nowIso : prevClusterAnalysis?.updatedAt || nowIso,
  };

  const nextAnalysesStore: EditorialAnalysesStore = {
    schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
    analyses: [clusterAnalysis, ...otherAnalyses],
  };

  // 6. History events (append-only on structural changes)
  const existingEvents = existingHistoryStore?.events ?? [];
  const eventsToPrepend: EditorialHistoryEvent[] = [...newEvents];
  if (newProposals.length > 0) {
    eventsToPrepend.unshift({
      id: `hist-prop-batch-${Date.now()}`,
      action: 'proposal_created',
      note: `${newProposals.length} proposta(s) de linkagem interna criada(s) por regras determinísticas locais (status: pendente de revisão).`,
      actor: 'local_script',
      createdAt: nowIso,
    });
  }
  if (hasStructuralChanges || isForce) {
    eventsToPrepend.unshift({
      id: `hist-audit-${Date.now()}`,
      action: 'audit_executed',
      note: `Auditoria executada: ${nextSummary.errors} erro(s), ${nextSummary.warnings} alerta(s), ${nextSummary.opportunities} oportunidade(s), ${nextSummary.implementedLinks} link(s) implementado(s).`,
      actor: 'local_script',
      createdAt: nowIso,
    });
  }

  const nextHistoryStore: EditorialHistoryStore = {
    schemaVersion: EDITORIAL_ARCHITECTURE_SCHEMA_VERSION,
    events: [...eventsToPrepend, ...existingEvents],
  };

  // 7. Strict validation BEFORE touching disk
  const vLinks = validateEditorialLinksStore(nextLinksStore, registry);
  const vAnalyses = validateEditorialAnalysesStore(nextAnalysesStore, registry);
  const vHistory = validateEditorialHistoryStore(nextHistoryStore);

  const allErrors = [...vLinks.errors, ...vAnalyses.errors, ...vHistory.errors];
  const allWarnings = [...vLinks.warnings, ...vAnalyses.warnings, ...vHistory.warnings];

  if (allErrors.length > 0) {
    console.error('[erro] Validação crítica falhou. Nenhum arquivo foi alterado:');
    for (const e of allErrors) console.error(`  - ${e}`);
    process.exit(1);
  }

  console.log('=== Auditoria de Arquitetura Editorial e Links Internos ===');
  console.log(`Modo: ${isDryRun ? 'simulação (--dry-run)' : 'local controlado'}`);
  console.log(`Versão do esquema: v${EDITORIAL_ARCHITECTURE_SCHEMA_VERSION}`);
  console.log(
    `Artigos analisados: ${INITIAL_ARTICLES.length} | Links contextuais reais: ${audit.outgoingArticleLinks} artigo->artigo, ${audit.categoryLinks} artigo->categoria, ${audit.bookLinks} artigo->livro`
  );
  console.log(
    `Cartões relacionados (seção independente): ${audit.relatedCards} (máx. ${rules.maxRelatedCards} por artigo)`
  );
  console.log(
    `Erros: ${nextSummary.errors} | Alertas: ${nextSummary.warnings} | Oportunidades: ${nextSummary.opportunities}`
  );
  console.log(
    `Isolados: ${audit.isolatedArticles.length} (${audit.isolatedArticles.join(', ') || 'nenhum'})`
  );
  console.log(
    `Sem entrada: ${audit.missingIncomingLinks.length} | Sem saída: ${audit.missingOutgoingLinks.length}`
  );
  console.log(
    `Novos implementados detectados: ${newlyImplementedCount} | Novas propostas locais: ${newProposals.length} | Total registrado: ${mergedLinks.length}`
  );

  if (allWarnings.length > 0) {
    console.log('Avisos de validação:');
    for (const w of allWarnings) console.log(`  - ${w}`);
  }

  if (!hasStructuralChanges && !isForce) {
    console.log(
      'Resultado: nenhuma alteração estrutural. Arquivos data/editorial-*.json mantidos intactos (idempotente).'
    );
    return;
  }

  if (isDryRun) {
    console.log(
      'Arquivos que seriam atualizados: data/editorial-links.json, data/editorial-analyses.json, data/editorial-link-history.json (não gravados em --dry-run).'
    );
    return;
  }

  writeJsonAtomic(LINKS_PATH, nextLinksStore);
  writeJsonAtomic(ANALYSES_PATH, nextAnalysesStore);
  writeJsonAtomic(HISTORY_PATH, nextHistoryStore);

  console.log(
    'Arquivos atualizados: data/editorial-links.json, data/editorial-analyses.json, data/editorial-link-history.json'
  );
  console.log(
    'Próximo passo: revise o diff (git diff data/) antes de realizar commit e envio ao GitHub.'
  );
}

main();
