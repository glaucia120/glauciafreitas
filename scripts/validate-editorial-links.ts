import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EDITORIAL_LINK_RULES,
  runEditorialLinkAudit,
  validateEditorialAnalysesStore,
  validateEditorialHistoryStore,
  validateEditorialLinksStore,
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

function readJsonStrict(filePath: string, hint: string): unknown {
  if (!fs.existsSync(filePath)) {
    console.error(`[erro] Arquivo ${path.basename(filePath)} não encontrado. ${hint}`);
    process.exit(1);
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(
      `[erro] ${path.basename(filePath)} contém JSON inválido: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }
}

function main(): void {
  const hint = 'Execute "npm run links:audit" localmente e faça commit dos arquivos.';
  const registry = readJsonStrict(
    REGISTRY_PATH,
    'Execute "npm run registry:sync" localmente e faça commit do arquivo.'
  ) as EditorialRegistryState;
  const linksRaw = readJsonStrict(LINKS_PATH, hint);
  const analysesRaw = readJsonStrict(ANALYSES_PATH, hint);
  const historyRaw = readJsonStrict(HISTORY_PATH, hint);

  const vLinks = validateEditorialLinksStore(linksRaw, registry);
  const vAnalyses = validateEditorialAnalysesStore(analysesRaw, registry);
  const vHistory = validateEditorialHistoryStore(historyRaw);

  const warnings = [...vLinks.warnings, ...vAnalyses.warnings, ...vHistory.warnings];
  const errors = [...vLinks.errors, ...vAnalyses.errors, ...vHistory.errors];

  const linksStore = linksRaw as EditorialLinksStore;
  const audit =
    errors.length === 0
      ? runEditorialLinkAudit({
          registry,
          articles: INITIAL_ARTICLES,
          categories: INITIAL_CATEGORIES,
          books: INITIAL_BOOKS,
          links: linksStore.links || [],
          rules: linksStore.rules || DEFAULT_EDITORIAL_LINK_RULES,
        })
      : null;

  if (audit) {
    for (const issue of audit.auditIssues) {
      if (issue.severity === 'error') {
        errors.push(`[auditoria] ${issue.message}`);
      }
    }
  }

  if (warnings.length > 0) {
    console.warn('[aviso] Alertas da Arquitetura Editorial:');
    for (const w of warnings) console.warn(`  - ${w}`);
  }

  if (errors.length > 0) {
    console.error('[erro] Validação da Arquitetura Editorial falhou:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  const implCount = (linksStore.links || []).filter((l) => l.status === 'implemented').length;
  const pendingCount = (linksStore.links || []).filter(
    (l) => l.status === 'proposed' || l.status === 'pending_review'
  ).length;
  console.log(
    `[ok] Arquitetura Editorial válida: ${linksStore.links.length} relações (${implCount} implementadas, ${pendingCount} pendentes), ${audit?.isolatedArticles.length ?? 0} artigo(s) isolado(s), 0 erros críticos.`
  );
}

main();
